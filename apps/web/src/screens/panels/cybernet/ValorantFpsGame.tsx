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
  type ValPhase,
  type ValPlayerInput,
  type ValShootOptions,
  type ValSpikeStatus,
  type ValTeam,
  type ValTransientEvent,
  type ValUseAbilityOptions,
  type ValWeaponId,
  type ValWeaponSlot,
} from '@cozy/game-data';
import { useCallback, useEffect, useRef, useState } from 'react';
import { net } from '../../../game/net';
import { triggerHaptic, useDevice } from '../../../lib/device';
import { addVirtualLookDelta, consumeVirtualLookDelta } from '../../../lib/virtual-input';
import { VirtualJoystick } from '../../../components/mobile/VirtualJoystick';
import { saveCyberPersonalBest } from './types';
import { ValorantAgentSelect } from './valorant/ValorantAgentSelect';
import { ValorantBuyMenu } from './valorant/ValorantBuyMenu';
import {
  ValorantHud,
  type ValCrosshairColor,
  type ValKillEmblemState,
  type ValKillFeedItem,
} from './valorant/ValorantHud';
import { ValorantLobby } from './valorant/ValorantLobby';
import { ValorantScoreboard } from './valorant/ValorantScoreboard';
import { valAudio } from './valorant/audio';
import {
  Valorant3DEngine,
  type ValEngineRenderState,
  type ValLocalCameraOverride,
} from './valorant/engine3d';
import { valVoice, type ValRadioLine } from './valorant/voice';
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
  insideSmoke: 'jett' | 'omen' | 'brimstone' | null;
  smokeMembraneAlpha: number;
  omenTpAlpha: number;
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

function isInstantCastAbility(agent: ValAgentId, slot: ValAbilitySlot): boolean {
  if (agent === 'jett') return true;
  if (agent === 'phoenix') return slot === 'C' || slot === 'X';
  if (agent === 'omen') return slot === 'Q';
  if (agent === 'sova') return slot === 'C' || slot === 'X';
  if (agent === 'sage') return slot === 'X';
  if (agent === 'reyna') return slot === 'Q' || slot === 'E' || slot === 'X';
  if (agent === 'brimstone') return slot === 'C';
  if (agent === 'chamber') return true;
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

function detectFootstepSurface(
  x: number,
  y: number,
  z: number,
  snap: ValMatchSnapshot,
  me: ValParticipantState,
): 'stone' | 'wood' | 'ice' {
  if (snap.now < me.slowUntil) return 'ice';
  for (const slow of snap.slows) {
    if (Math.hypot(x - slow.x, z - slow.z) <= slow.radius + 0.3) {
      return 'ice';
    }
  }
  for (const ramp of ASCENT_MAP_RAMPS) {
    if (x >= ramp.x1 - 0.3 && x <= ramp.x2 + 0.3 && z >= ramp.z1 - 0.3 && z <= ramp.z2 + 0.3) {
      return 'wood';
    }
  }
  if (y > 0.14) return 'wood';
  return 'stone';
}

export function ValorantFpsGame({ soundEnabled, playerName = 'Đặc Vụ HNT', playerId }: ValorantFpsGameProps) {
  const defaultLocalId = playerId && playerId.trim().length > 0 ? playerId : 'local_player';

  const [onlineAvailable, setOnlineAvailable] = useState<boolean>(() => isCyberNetConnected());
  const [lobbies, setLobbies] = useState<ValLobbySummary[]>([]);
  const [snapshot, setSnapshot] = useState<ValMatchSnapshot | null>(null);
  const [myId, setMyId] = useState<string>(defaultLocalId);
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [previewAgent, setPreviewAgent] = useState<ValAgentId>('jett');

  const [pointerLocked, setPointerLocked] = useState(false);
  const [buyMenuOpen, setBuyMenuOpen] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [tabScoreboard, setTabScoreboard] = useState(false);
  const [adsZoom, setAdsZoom] = useState(1);
  const [crosshairColor, setCrosshairColor] = useState<ValCrosshairColor>('cyan');
  const [sensitivity, setSensitivity] = useState(1.0);
  const [equippedAbility, setEquippedAbility] = useState<ValAbilitySlot | null>(null);
  const [sovaBounces, setSovaBounces] = useState<0 | 1 | 2>(0);
  const [sageWallRotated, setSageWallRotated] = useState(false);
  const [omenMapMode, setOmenMapMode] = useState<'smoke' | 'ult' | null>(null);
  const [brimMapMode, setBrimMapMode] = useState<'smoke' | 'orbital' | null>(null);
  const [killFeed, setKillFeed] = useState<ValKillFeedItem[]>([]);
  const [killEmblem, setKillEmblem] = useState<ValKillEmblemState | null>(null);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);
  const [radioLines, setRadioLines] = useState<ValRadioLine[]>([]);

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
    smokeMembraneAlpha: 0,
    omenTpAlpha: 0,
    damageFlashAlpha: 0,
    hitmarkerAlpha: 0,
    hitmarkerHeadshot: false,
    sovaChargeRatio: 0.35,
    sovaCharging: false,
  });

  // Sync audio & voice mute state
  useEffect(() => {
    valAudio.setEnabled(soundEnabled);
    valVoice.setEnabled(soundEnabled);
  }, [soundEnabled]);

  // Subscribe to voice radio subtitles
  useEffect(() => {
    return valVoice.subscribe(setRadioLines);
  }, []);

  // Mutable refs for 60 FPS RAF loop & zero stale closures
  const sessionModeRef = useRef<'none' | 'local' | 'online'>('none');
  const localSimRef = useRef<ValorantMatchSim | null>(null);
  const snapshotRef = useRef<ValMatchSnapshot | null>(null);
  const myIdRef = useRef<string>(defaultLocalId);
  myIdRef.current = myId;
  const previewAgentRef = useRef<ValAgentId>(previewAgent);
  previewAgentRef.current = previewAgent;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<Valorant3DEngine | null>(null);

  const keysRef = useRef<Set<string>>(new Set());
  const mouseDownLeftRef = useRef(false);
  const dragAimingRef = useRef(false);
  const lastDragPosRef = useRef<{ x: number; y: number } | null>(null);
  const touchControlsActive = useDevice((s) => s.touchControlsActive);
  const touchControlsRef = useRef(touchControlsActive);
  touchControlsRef.current = touchControlsActive;
  const valTouchRef = useRef({
    forward: 0,
    right: 0,
    jump: false,
    crouch: false,
    walk: false,
    lookPointerId: null as number | null,
    lastLookX: 0,
    lastLookY: 0,
  });
  const [touchCrouch, setTouchCrouch] = useState(false);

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
  const brimMapModeRef = useRef<'smoke' | 'orbital' | null>(brimMapMode);
  brimMapModeRef.current = brimMapMode;
  const pointerLockedRef = useRef(pointerLocked);
  pointerLockedRef.current = pointerLocked;
  const omenTpTargetRef = useRef<{ x: number; z: number } | null>(null);
  const wasShroudedStepRef = useRef(false);
  const wasChamberTpRef = useRef(false);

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
  const strideDistRef = useRef(0);

  const lastEventIdRef = useRef(0);
  const lastRoundNumberRef = useRef(0);
  const lastPhaseRef = useRef<ValPhase | null>(null);
  const lastSpikeStatusRef = useRef<ValSpikeStatus | null>(null);
  const lastDefuseCheckpointRef = useRef(false);
  const roundKillCountRef = useRef(0);
  const firstBloodDoneRef = useRef(false);
  const lastPlayerAnnouncedRef = useRef(false);
  const matchEndReportedRef = useRef(false);
  const emblemCounterRef = useRef(1);

  const errorTimerRef = useRef<number | undefined>(undefined);
  const emblemTimerRef = useRef<number | undefined>(undefined);
  const bannerTimerRef = useRef<number | undefined>(undefined);

  const showError = useCallback((msg: string) => {
    setErrorToast(msg);
    valAudio.playUi('sell');
    window.clearTimeout(errorTimerRef.current);
    errorTimerRef.current = window.setTimeout(() => setErrorToast(null), 3200);
  }, []);

  const showBanner = useCallback((text: string, durationMs = 2600) => {
    setBannerNotice(text);
    window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => setBannerNotice(null), durationMs);
  }, []);

  const showKillEmblem = useCallback((streak: number, headshot: boolean, label: string) => {
    emblemCounterRef.current += 1;
    setKillEmblem({ id: emblemCounterRef.current, streak, headshot, label });
    window.clearTimeout(emblemTimerRef.current);
    emblemTimerRef.current = window.setTimeout(() => setKillEmblem(null), 2600);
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
    setBrimMapMode(null);
    omenTpTargetRef.current = null;
    wasShroudedStepRef.current = false;
    wasChamberTpRef.current = false;
    sovaChargeStartRef.current = null;
    spikeHoldingRef.current = false;
    recoilBloomRef.current = 0;
    strideDistRef.current = 0;
    roundKillCountRef.current = 0;
    firstBloodDoneRef.current = false;
    lastPlayerAnnouncedRef.current = false;
    spectateIndexRef.current = 0;
    lastSpikeStatusRef.current = snap.spike.status;
    lastDefuseCheckpointRef.current = snap.spike.defuseCheckpoint;
  }, []);

  // Process snapshot phase transitions, spike transitions, and deduplicated events
  const processSnapshotEvents = useCallback(
    (snap: ValMatchSnapshot, activeId: string) => {
      const me = snap.participants.find((p) => p.id === activeId) ?? null;

      // Detect round transition
      if (snap.roundNumber !== lastRoundNumberRef.current && snap.roundNumber > 0) {
        lastRoundNumberRef.current = snap.roundNumber;
        resetLocalRoundVisuals(snap, activeId);
        if (snap.phase === 'buy') {
          showBanner(`VÒNG ${snap.roundNumber} · GIAI ĐOẠN MUA ĐỒ [B]`, 2200);
        }
      }

      // Detect phase transitions for authentic Announcer + Agent callouts
      if (snap.phase !== lastPhaseRef.current) {
        const prevPhase = lastPhaseRef.current;
        lastPhaseRef.current = snap.phase;

        if (snap.phase === 'buy') {
          valVoice.speakAnnouncer('buy_phase');
          if (me?.agent && prevPhase !== 'agent_select') {
            valVoice.speakAgent(me.agent, 'round_start');
          }
        } else if (snap.phase === 'combat' && prevPhase === 'buy') {
          valVoice.speakAnnouncer('combat_start');
        } else if (snap.phase === 'halftime') {
          valVoice.speakAnnouncer('halftime');
        } else if (snap.phase === 'round_end' && me) {
          const won = snap.lastRoundWinner === me.team;
          valAudio.playUi(won ? 'round_win' : 'round_lose');
          const allies = snap.participants.filter((p) => p.team === me.team);
          const aliveAllies = allies.filter((p) => p.alive).length;
          if (won && allies.length >= 2 && aliveAllies === allies.length) {
            valVoice.speakAnnouncer('flawless');
          } else if (won && allies.length >= 2 && aliveAllies === 1) {
            valVoice.speakAnnouncer('clutch');
            if (me.alive && me.agent) {
              valVoice.speakAgent(me.agent, 'clutch');
            }
          } else {
            valVoice.speakAnnouncer(won ? 'round_win' : 'round_lose');
          }
        }
      }

      // Detect spike status transitions (plant_start / defuse_start / defuse_half / detonate)
      if (snap.spike.status !== lastSpikeStatusRef.current) {
        const nextStatus = snap.spike.status;
        lastSpikeStatusRef.current = nextStatus;
        if (nextStatus === 'planting') {
          valAudio.playSpikeEvent('plant_start');
        } else if (nextStatus === 'defusing') {
          valAudio.playSpikeEvent('defuse_start');
        } else if (nextStatus === 'detonated') {
          valAudio.playSpikeEvent('detonate');
        }
      }
      if (snap.spike.defuseCheckpoint && !lastDefuseCheckpointRef.current) {
        lastDefuseCheckpointRef.current = true;
        valAudio.playSpikeEvent('defuse_half');
      } else if (!snap.spike.defuseCheckpoint) {
        lastDefuseCheckpointRef.current = false;
      }

      // Match end reporting & victory/defeat audio/voice
      if (snap.phase === 'match_end' && !matchEndReportedRef.current) {
        matchEndReportedRef.current = true;
        releasePointerLock();
        setBuyMenuOpen(false);
        setOmenMapMode(null);
        setBrimMapMode(null);
        if (me) {
          const hsRate = me.kills > 0 ? Math.round((me.headshots / me.kills) * 100) : 0;
          saveCyberPersonalBest({
            valBestScore: me.damageDealt,
            valBestHsRate: hsRate,
            valBestRound: snap.roundNumber,
            valTotalKills: me.kills,
          });
          const wonMatch = snap.matchWinner === me.team;
          valAudio.playUi(wonMatch ? 'match_win' : 'match_lose');
          valVoice.speakAnnouncer(wonMatch ? 'victory' : 'defeat');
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
      let brimSmokeVoiced = false;

      for (const ev of newEvents) {
        switch (ev.kind) {
          case 'shot': {
            const wId = ev.weaponId ?? 'vandal';
            valAudio.playWeaponShot(wId, VAL_WEAPONS[wId].suppressed);
            break;
          }
          case 'hit': {
            if (ev.actorId === activeId) {
              hitmarkerRef.current = { alpha: 1.0, headshot: Boolean(ev.headshot) };
              const victim = snap.participants.find((p) => p.id === ev.victimId);
              const armorHit = Boolean(victim && victim.shield > 0);
              valAudio.playHit(Boolean(ev.headshot), armorHit);
            }
            if (ev.victimId === activeId) {
              damageFlashRef.current = 0.85;
            }
            break;
          }
          case 'kill': {
            const weaponLabel =
              ev.agent === 'chamber' && ev.abilitySlot === 'Q'
                ? 'Headhunter'
                : ev.agent === 'chamber' && ev.abilitySlot === 'X'
                  ? 'Tour De Force'
                  : ev.weaponId
                    ? VAL_WEAPONS[ev.weaponId].name
                    : ev.abilitySlot
                      ? `Kỹ năng [${ev.abilitySlot}]`
                      : 'Hạ gục';
            addedKills.push({
              id: ev.id,
              killerName: ev.actorName ?? 'Đặc Vụ',
              killerTeam: ev.team ?? 'attack',
              killerAgent: ev.agent,
              victimName: ev.victimName ?? 'Mục tiêu',
              weaponId: ev.weaponId,
              abilitySlot: ev.abilitySlot,
              weaponLabel,
              headshot: Boolean(ev.headshot),
            });

            if (ev.actorId === activeId) {
              roundKillCountRef.current += 1;
              const streak = Math.min(5, ev.streak ?? roundKillCountRef.current);
              valAudio.playKillChime(streak, Boolean(ev.headshot));

              let label = 'HẠ GỤC';
              if (streak >= 5) label = 'ACE!!';
              else if (streak === 4) label = 'QUADRA KILL';
              else if (streak === 3) label = 'TRIPLE KILL';
              else if (streak === 2) label = 'DOUBLE KILL';
              else if (!firstBloodDoneRef.current) label = 'FIRST BLOOD';

              showKillEmblem(streak, Boolean(ev.headshot), label);
              const killerAgent = me?.agent ?? ev.agent ?? 'jett';
              valVoice.speakAgent(killerAgent, streak >= 5 ? 'ace' : 'kill');
              if (streak >= 5) {
                valVoice.speakAnnouncer('ace');
              }
            }

            // Last player standing announcer check
            if (me && !lastPlayerAnnouncedRef.current && snap.mode !== 'range') {
              const myTeamRoster = snap.participants.filter((p) => p.team === me.team);
              const aliveMyTeam = myTeamRoster.filter((p) => p.alive);
              if (myTeamRoster.length >= 2 && aliveMyTeam.length === 1 && ev.team !== me.team) {
                lastPlayerAnnouncedRef.current = true;
                valVoice.speakAnnouncer('last_player');
              }
            }

            firstBloodDoneRef.current = true;
            break;
          }
          case 'ability': {
            const ag = ev.agent ?? 'jett';
            const sl = ev.abilitySlot ?? 'C';
            valAudio.playAbility(ag, sl);
            if (ev.actorId === activeId || sl === 'X') {
              const enemyCast = Boolean(me && ev.team && ev.team !== me.team);
              valVoice.speakAgent(ag, sl, enemyCast);
            }
            break;
          }
          case 'flash_pop':
            valAudio.playAbility(ev.agent ?? 'phoenix', 'flash');
            break;
          case 'smoke_pop':
            valAudio.playAbility(ev.agent ?? 'omen', 'smoke');
            break;
          case 'shock_blast':
            valAudio.playAbility('sova', 'shock');
            break;
          case 'recon_pulse':
            valAudio.playAbility('sova', 'recon_ping');
            break;
          case 'hunters_beam': {
            valAudio.playAbility('sova', 'hunters_beam');
            const enemyCast = Boolean(me && ev.team && ev.team !== me.team);
            if (ev.actorId === activeId || enemyCast) {
              valVoice.speakAgent('sova', 'X', enemyCast);
            }
            break;
          }
          case 'ice_wall':
            valAudio.playAbility('sage', 'C');
            if (ev.actorId === activeId) {
              valVoice.speakAgent('sage', 'C');
            }
            break;
          case 'ice_break':
            valAudio.playAbility('sage', 'ice_break');
            break;
          case 'tp': {
            const ag = ev.agent ?? 'omen';
            valAudio.playAbility(ag, 'tp');
            if (ev.abilitySlot === 'X') {
              const enemyCast = Boolean(me && ev.team && ev.team !== me.team);
              valVoice.speakAgent(ag, 'X', enemyCast);
            }
            break;
          }
          case 'dash': {
            const ag = ev.agent ?? 'jett';
            const sl = ev.abilitySlot ?? 'E';
            valAudio.playAbility(ag, sl);
            if (ev.actorId === activeId) {
              valVoice.speakAgent(ag, sl);
            }
            break;
          }
          case 'spike_beep': {
            const remMs = snap.spike.detonateAt - snap.now;
            const urgency: 0 | 1 | 2 | 3 = remMs <= 5000 ? 3 : remMs <= 10000 ? 2 : remMs <= 20000 ? 1 : 0;
            valAudio.playSpikeBeep(urgency);
            break;
          }
          case 'spike_plant':
            valAudio.playSpikeEvent('planted');
            valVoice.speakAnnouncer('spike_planted');
            if (ev.actorId === activeId && (ev.agent || me?.agent)) {
              valVoice.speakAgent(ev.agent ?? me?.agent ?? 'jett', 'plant');
            }
            if (ev.label) showBanner(ev.label, 2800);
            break;
          case 'spike_defuse':
            valAudio.playSpikeEvent('defused');
            valVoice.speakAnnouncer('spike_defused');
            if (ev.actorId === activeId && (ev.agent || me?.agent)) {
              valVoice.speakAgent(ev.agent ?? me?.agent ?? 'sage', 'defuse');
            }
            if (ev.label) showBanner(ev.label, 2800);
            break;
          case 'barrier_drop':
            valAudio.playUi('barrier_drop');
            setBuyMenuOpen(false);
            showBanner(`VÒNG ${snap.roundNumber} · BẮT ĐẦU!`, 2000);
            break;
          case 'heal':
            valAudio.playAbility('sage', 'heal');
            if (ev.actorId === activeId) {
              valVoice.speakAgent('sage', 'E');
            }
            break;
          case 'resurrect': {
            valAudio.playAbility('sage', 'resurrect');
            const enemyCast = Boolean(me && ev.team && ev.team !== me.team);
            valVoice.speakAgent('sage', 'X', enemyCast);
            if (ev.label) showBanner(ev.label, 2600);
            break;
          }
          case 'round_banner':
            if (ev.label) showBanner(ev.label, 2500);
            break;
          case 'omen_tp_start':
            valAudio.playAbility('omen', 'omen_tp_start');
            if (ev.actorId === activeId) {
              valVoice.speakAgent('omen', 'C');
            }
            break;
          case 'omen_tp_arrive':
            valAudio.playAbility('omen', 'omen_tp_arrive');
            break;
          case 'reyna_leer':
            valAudio.playAbility('reyna', 'reyna_leer');
            if (ev.actorId === activeId) {
              valVoice.speakAgent('reyna', 'C');
            }
            break;
          case 'reyna_devour':
            valAudio.playAbility('reyna', 'reyna_devour');
            if (ev.actorId === activeId) {
              valVoice.speakAgent('reyna', 'Q');
            }
            break;
          case 'reyna_dismiss':
            valAudio.playAbility('reyna', 'reyna_dismiss');
            if (ev.actorId === activeId) {
              valVoice.speakAgent('reyna', 'E');
            }
            break;
          case 'reyna_empress': {
            valAudio.playAbility('reyna', 'reyna_empress');
            const enemyCast = Boolean(me && ev.team && ev.team !== me.team);
            valVoice.speakAgent('reyna', 'X', enemyCast);
            break;
          }
          case 'brim_stim':
            valAudio.playAbility('brimstone', 'brim_stim');
            if (ev.actorId === activeId) {
              valVoice.speakAgent('brimstone', 'C');
            }
            break;
          case 'brim_sky_smoke':
            valAudio.playAbility('brimstone', 'brim_sky_smoke');
            if (ev.actorId === activeId && !brimSmokeVoiced) {
              brimSmokeVoiced = true;
              valVoice.speakAgent('brimstone', 'E');
            }
            break;
          case 'brim_orbital': {
            valAudio.playAbility('brimstone', 'brim_orbital');
            const enemyCast = Boolean(me && ev.team && ev.team !== me.team);
            valVoice.speakAgent('brimstone', 'X', enemyCast);
            break;
          }
          case 'chamber_trap':
            valAudio.playAbility('chamber', 'chamber_trap');
            if (ev.actorId === activeId) {
              valVoice.speakAgent('chamber', 'C');
            }
            break;
          case 'chamber_tp':
            valAudio.playAbility('chamber', 'chamber_tp');
            if (ev.actorId === activeId) {
              valVoice.speakAgent('chamber', 'E');
            }
            break;
          case 'chamber_ult': {
            valAudio.playAbility('chamber', 'chamber_ult');
            const enemyCast = Boolean(me && ev.team && ev.team !== me.team);
            valVoice.speakAgent('chamber', 'X', enemyCast);
            break;
          }
        }
      }

      if (addedKills.length > 0) {
        setKillFeed((prev) => {
          const seen = new Set(prev.map((k) => k.id));
          const uniqueNew = addedKills.filter((k) => !seen.has(k.id));
          if (uniqueNew.length === 0) return prev;
          return [...uniqueNew, ...prev].slice(0, 5);
        });
      }
    },
    [releasePointerLock, resetLocalRoundVisuals, showBanner, showKillEmblem],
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

    const isShroudedNow = me.shroudedStep !== null;
    const isChamberTpNow = me.chamberAnchor !== null && me.chamberAnchor.tpFinishAt > 0;
    const justArrivedFromTp =
      (wasShroudedStepRef.current && !isShroudedNow) || (wasChamberTpRef.current && !isChamberTpNow);
    wasShroudedStepRef.current = isShroudedNow;
    wasChamberTpRef.current = isChamberTpNow;

    const err = Math.hypot(me.x - pred.x, me.y - pred.y, me.z - pred.z);
    const teleporting = me.dashUntil > snap.now || justArrivedFromTp || err > 1.85;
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
      lastPhaseRef.current = payload.snapshot.phase;
      matchEndReportedRef.current = false;
      valVoice.clear();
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
      lastPhaseRef.current = null;
      valVoice.clear();
      setSnapshot(null);
      setBuyMenuOpen(false);
      setTabScoreboard(false);
      setOmenMapMode(null);
      setBrimMapMode(null);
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
      valVoice.clear();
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
      valAudio.playUi('buy');
      valVoice.clear();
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
      lastPhaseRef.current = 'agent_select';
      matchEndReportedRef.current = false;
      setKillFeed([]);
      setPreviewAgent('jett');
      setMyId(defaultLocalId);
      myIdRef.current = defaultLocalId;
      setBuyMenuOpen(false);
      setTabScoreboard(false);
      setOmenMapMode(null);
      setBrimMapMode(null);
      setEquippedAbility(null);

      const snap = sim.getSnapshot(defaultLocalId);
      snapshotRef.current = snap;
      setSnapshot(snap);
      resetLocalRoundVisuals(snap, defaultLocalId);
    },
    [defaultLocalId, playerName, resetLocalRoundVisuals],
  );

  const handleCreateOnlineLobby = useCallback(
    (mode: ValGameMode) => {
      valAudio.playUi('buy');
      if (!isCyberNetConnected()) {
        handleStartSolo(mode);
        return;
      }
      net.send('val:create_lobby', { mode, name: `Phòng của ${playerName}` });
    },
    [handleStartSolo, playerName],
  );

  const handleJoinOnlineLobby = useCallback((matchId: string, preferredTeam?: ValTeam) => {
    valAudio.playUi('buy');
    if (!isCyberNetConnected()) return;
    net.send('val:join_lobby', preferredTeam ? { matchId, preferredTeam } : { matchId });
  }, []);

  const handleRefreshLobbies = useCallback(() => {
    valAudio.playUi('hover');
    if (isCyberNetConnected()) {
      net.send('val:get_lobbies', {});
    }
  }, []);

  const handleLeaveLobby = useCallback(() => {
    valAudio.playUi('sell');
    valVoice.clear();
    releasePointerLock();
    if (sessionModeRef.current === 'online' && isCyberNetConnected()) {
      net.send('val:leave_lobby', {});
    }
    sessionModeRef.current = 'none';
    localSimRef.current = null;
    snapshotRef.current = null;
    lastPhaseRef.current = null;
    setSnapshot(null);
    setBuyMenuOpen(false);
    setTabScoreboard(false);
    setOmenMapMode(null);
    setBrimMapMode(null);
    setEquippedAbility(null);
    setAdsZoom(1);
    if (isCyberNetConnected()) {
      net.send('val:get_lobbies', {});
    }
  }, [releasePointerLock]);

  const handleSwitchTeam = useCallback(
    (team: ValTeam) => {
      valAudio.playUi('hover');
      if (sessionModeRef.current === 'online') {
        net.send('val:switch_team', { team });
      } else if (localSimRef.current) {
        localSimRef.current.switchTeam(myIdRef.current, team);
        syncLocalSnapshotNow();
      }
    },
    [syncLocalSnapshotNow],
  );

  const handleStartSelect = useCallback(() => {
    valAudio.playUi('buy');
    if (sessionModeRef.current === 'online') {
      net.send('val:start_select', {});
    } else if (localSimRef.current) {
      localSimRef.current.startAgentSelect();
      syncLocalSnapshotNow();
    }
  }, [syncLocalSnapshotNow]);

  const handlePickAgent = useCallback(
    (agent: ValAgentId) => {
      valAudio.playUi('hover');
      setPreviewAgent(agent);
      if (sessionModeRef.current === 'online') {
        net.send('val:pick_agent', { agent });
      } else if (localSimRef.current) {
        localSimRef.current.pickAgent(myIdRef.current, agent);
        syncLocalSnapshotNow();
      }
    },
    [syncLocalSnapshotNow],
  );

  const handleLockAgent = useCallback(() => {
    const snap = snapshotRef.current;
    const me = snap?.participants.find((p) => p.id === myIdRef.current);
    const chosenAgent: ValAgentId = me?.agent ?? previewAgentRef.current;
    valAudio.playUi('lock_in');
    valVoice.speakAgent(chosenAgent, 'lock_in');
    if (sessionModeRef.current === 'online') {
      net.send('val:lock_agent', {});
    } else if (localSimRef.current) {
      localSimRef.current.lockAgent(myIdRef.current);
      syncLocalSnapshotNow();
    }
  }, [syncLocalSnapshotNow]);

  const handleBuyItem = useCallback(
    (kind: ValBuyItemKind, itemId: string) => {
      if (sessionModeRef.current === 'online') {
        valAudio.playUi('buy');
        net.send('val:buy', { kind, itemId });
      } else if (localSimRef.current) {
        const res = localSimRef.current.buyItem(myIdRef.current, kind, itemId);
        if (res.ok) {
          valAudio.playUi('buy');
          syncLocalSnapshotNow();
        } else {
          showError('Không đủ Creds hoặc không thể mua vật phẩm này.');
        }
      }
    },
    [showError, syncLocalSnapshotNow],
  );

  const handleSellItem = useCallback(
    (kind: ValBuyItemKind, itemId: string) => {
      if (sessionModeRef.current === 'online') {
        valAudio.playUi('sell');
        net.send('val:sell', { kind, itemId });
      } else if (localSimRef.current) {
        const res = localSimRef.current.sellItem(myIdRef.current, kind, itemId);
        if (res.ok) {
          valAudio.playUi('sell');
          syncLocalSnapshotNow();
        }
      }
    },
    [syncLocalSnapshotNow],
  );

  const handleReadyBuy = useCallback(() => {
    valAudio.playUi('buy');
    setBuyMenuOpen(false);
    if (sessionModeRef.current === 'online') {
      net.send('val:ready_buy', { ready: true });
    } else if (localSimRef.current) {
      localSimRef.current.setBuyReady(myIdRef.current, true);
      syncLocalSnapshotNow();
    }
  }, [syncLocalSnapshotNow]);

  const handleRematch = useCallback(() => {
    valAudio.playUi('buy');
    if (sessionModeRef.current === 'online') {
      net.send('val:rematch', {});
    } else if (snapshotRef.current) {
      handleStartSolo(snapshotRef.current.mode);
    }
  }, [handleStartSolo]);

  const sendSwitchWeapon = useCallback(
    (slot: ValWeaponSlot) => {
      const snap = snapshotRef.current;
      const me = snap?.participants.find((p) => p.id === myIdRef.current);
      const targetWeapon: ValWeaponId =
        slot === 'melee'
          ? 'knife'
          : slot === 'primary' && me?.primary
            ? me.primary
            : (me?.secondary ?? 'classic');

      setEquippedAbility(null);
      setOmenMapMode(null);
      setBrimMapMode(null);
      setAdsZoom(1);
      sovaChargeStartRef.current = null;
      valAudio.playWeaponEquip(targetWeapon);
      if (sessionModeRef.current === 'online') {
        net.send('val:switch_weapon', { slot });
      } else if (localSimRef.current) {
        localSimRef.current.switchWeapon(myIdRef.current, slot);
        syncLocalSnapshotNow();
      }
    },
    [syncLocalSnapshotNow],
  );

  const sendReload = useCallback(() => {
    const snap = snapshotRef.current;
    const me = snap?.participants.find((p) => p.id === myIdRef.current);
    if (!me || !me.alive) return;
    if (me.headhunterActive || me.tourDeForceActive) return;
    const wId = getActiveWeaponId(me);
    const spec = VAL_WEAPONS[wId];
    if (wId === 'knife') return;
    const ammo = me.ammo[wId];
    if (ammo.mag >= spec.magSize) return;
    if (snap && snap.mode !== 'range' && ammo.reserve <= 0) return;

    setAdsZoom(1);
    engineRef.current?.triggerReload(spec.reloadSec);
    valAudio.playWeaponReload(wId);
    if (sessionModeRef.current === 'online') {
      net.send('val:reload', {});
    } else if (localSimRef.current) {
      localSimRef.current.startReload(myIdRef.current);
      syncLocalSnapshotNow();
    }
  }, [syncLocalSnapshotNow]);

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

      if (sessionModeRef.current === 'online') {
        net.send('val:ability', { slot, ...opts });
        engineRef.current?.triggerAbilityCast(me.agent, slot);
      } else if (localSimRef.current) {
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
          } else if (res.reason === 'no_soul_orb') {
            showError('Chưa có Cầu Linh Hồn! Hạ gục hoặc hỗ trợ hạ địch để kích hoạt.');
          } else if (res.reason === 'anchor_out_of_range') {
            showError('Ngoài tầm 18m của Mỏ Neo Điểm Hẹn! Hãy di chuyển lại gần hơn.');
          } else if (res.reason === 'ability_on_cooldown') {
            showError('Kỹ năng đang hồi chiêu!');
          } else if (res.reason === 'ult_not_ready') {
            showError('Chiêu cuối chưa đủ điểm!');
          } else if (res.reason === 'no_ability_charges') {
            showError('Đã hết lượt sử dụng kỹ năng này!');
          }
          return;
        }
        engineRef.current?.triggerAbilityCast(me.agent, slot);
        syncLocalSnapshotNow();
      }
      setEquippedAbility(null);
      setOmenMapMode(null);
      setBrimMapMode(null);
      omenTpTargetRef.current = null;
      sovaChargeStartRef.current = null;
    },
    [showError, syncLocalSnapshotNow],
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

      // Omen [X] From The Shadows: pressing X again during channel cancels teleport cleanly!
      if (me.agent === 'omen' && slot === 'X' && me.omenUltTarget !== null) {
        sendCastAbility('X', {});
        return;
      }

      // Agent-specific charge & readiness checks
      if (me.agent === 'reyna' && (slot === 'Q' || slot === 'E')) {
        const empressFreeDismiss = slot === 'E' && snap.now < me.empressUntil;
        const hasSoulCharge =
          snap.mode === 'range' || empressFreeDismiss || me.abilityCharges.Q > 0 || me.abilityCharges.E > 0;
        if (!hasSoulCharge) {
          showError('Đã hết điểm Linh Hồn cho Hấp Thụ / Bất Diệt!');
          return;
        }
        if (snap.mode !== 'range') {
          const hasOrb = snap.soulOrbs.some((o) => o.ownerId === me.id && o.expiresAt > snap.now);
          if (!hasOrb) {
            showError('Chưa có Cầu Linh Hồn! Hạ gục hoặc hỗ trợ hạ địch để tạo Cầu Linh Hồn.');
            return;
          }
        }
      } else if (me.agent === 'chamber' && slot === 'Q') {
        if (!me.headhunterActive) {
          const avail = Math.max(me.headhunterAmmo, me.abilityCharges.Q);
          if (snap.mode !== 'range' && avail <= 0) {
            showError('Headhunter đã hết đạn! Mua thêm đạn trong Cửa Hàng [B].');
            return;
          }
        }
      } else if (me.agent === 'chamber' && slot === 'E') {
        if (snap.mode !== 'range' && snap.now < me.abilityCooldownUntil.E) {
          const cdSec = Math.ceil((me.abilityCooldownUntil.E - snap.now) / 1000);
          showError(`Điểm Hẹn đang hồi chiêu (${cdSec}s)!`);
          return;
        }
        if (me.chamberAnchor) {
          const dist = Math.hypot(
            predRef.current.x - me.chamberAnchor.x,
            predRef.current.z - me.chamberAnchor.z,
          );
          if (dist > 18.0) {
            showError(`Ngoài tầm Mỏ Neo (${dist.toFixed(1)}m / 18m)!`);
            return;
          }
        }
      } else if (me.agent === 'chamber' && slot === 'X') {
        if (me.tourDeForceAmmo <= 0 && snap.mode !== 'range' && me.ultPoints < me.ultMax) {
          showError(`Chiêu cuối cần ${me.ultMax} điểm (hiện có ${me.ultPoints}/${me.ultMax}).`);
          return;
        }
      } else if (slot === 'X') {
        if (snap.mode !== 'range' && me.ultPoints < me.ultMax) {
          showError(`Chiêu cuối cần ${me.ultMax} điểm (hiện có ${me.ultPoints}/${me.ultMax}).`);
          return;
        }
      } else if (snap.mode !== 'range' && me.abilityCharges[slot] <= 0) {
        showError(`Kỹ năng [${slot}] đã hết lượt sử dụng.`);
        return;
      }

      setAdsZoom(1);

      // Omen E (Dark Cover) & X (From The Shadows) -> open Omen Tactical Map Overlay
      if (me.agent === 'omen' && (slot === 'E' || slot === 'X')) {
        if (omenMapModeRef.current === (slot === 'E' ? 'smoke' : 'ult') && slot === 'E') {
          const dir = valAimToDirection(predRef.current.yaw, 0);
          sendCastAbility('E', {
            targetX: predRef.current.x + dir.x * 12,
            targetZ: predRef.current.z + dir.z * 12,
          });
          return;
        }
        releasePointerLock();
        setBrimMapMode(null);
        setEquippedAbility(slot);
        setOmenMapMode(slot === 'E' ? 'smoke' : 'ult');
        return;
      }

      // Brimstone E (Sky Smoke Multi-Smoke iPad) & X (Orbital Strike Satellite Map)
      if (me.agent === 'brimstone' && (slot === 'E' || slot === 'X')) {
        releasePointerLock();
        setOmenMapMode(null);
        setEquippedAbility(slot);
        setBrimMapMode(slot === 'E' ? 'smoke' : 'orbital');
        return;
      }

      if (isInstantCastAbility(me.agent, slot)) {
        sendCastAbility(slot);
        return;
      }

      setOmenMapMode(null);
      setBrimMapMode(null);
      sovaChargeStartRef.current = null;
      setEquippedAbility((prev) => (prev === slot ? null : slot));
      valAudio.playUi('hover');
    },
    [releasePointerLock, sendCastAbility, showError],
  );

  const performShoot = useCallback(
    (secondaryFire = false) => {
      const snap = snapshotRef.current;
      const me = snap?.participants.find((p) => p.id === myIdRef.current);
      if (!snap || !me || !me.alive) return;
      if (snap.phase !== 'combat' && snap.phase !== 'planted' && snap.phase !== 'round_end') return;
      if (me.shroudedStep !== null || snap.now < me.dismissUntil || me.omenUltTarget !== null) return;

      const nowPerf = performance.now();
      const weaponId = getActiveWeaponId(me);
      const spec = VAL_WEAPONS[weaponId];
      const fireRateMult = (snap.now < me.empressUntil ? 1.15 : 1) * (snap.now < me.stimBuffUntil ? 1.15 : 1);
      const isTourDeForce = me.tourDeForceActive && me.tourDeForceAmmo > 0;
      const isHeadhunter = me.headhunterActive;

      const minIntervalMs =
        me.huntersFuryShots > 0
          ? 750
          : me.bladeStormKnives > 0
            ? secondaryFire
              ? 420
              : 165
            : isTourDeForce
              ? Math.round(850 / fireRateMult)
              : isHeadhunter
                ? Math.round(250 / fireRateMult)
                : secondaryFire && weaponId === 'classic'
                  ? Math.round(420 / fireRateMult)
                  : secondaryFire && weaponId === 'knife'
                    ? 950
                    : Math.round(1000 / Math.max(0.5, spec.fireRate * fireRateMult));

      if (nowPerf - lastLocalShotMsRef.current < minIntervalMs * 0.88) return;

      if (
        me.huntersFuryShots <= 0 &&
        me.bladeStormKnives <= 0 &&
        !isTourDeForce &&
        !isHeadhunter &&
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
          valAudio.playWeaponReload(weaponId);
        }
        syncLocalSnapshotNow();
      }

      if (fired) {
        const visualWeapon: ValWeaponId = isTourDeForce ? 'operator' : isHeadhunter ? 'sheriff' : weaponId;
        const kick =
          me.bladeStormKnives > 0 || me.huntersFuryShots > 0
            ? 0.015
            : isTourDeForce
              ? 0.048
              : isHeadhunter
                ? 0.032
                : spec.recoilKick;
        const climb = isTourDeForce ? 0.036 : isHeadhunter ? 0.024 : spec.recoilClimb;
        engineRef.current?.triggerLocalShot(visualWeapon, kick);
        recoilBloomRef.current = Math.min(0.08, recoilBloomRef.current + climb * 0.9);
        pred.pitch = clamp(pred.pitch + climb * 0.42, -1.45, 1.45);
        // Unscope Operator, Marshal & Chamber Tour De Force automatically after shot like real VALORANT;
        // also drop Headhunter 1.5x ADS cleanly when firing its final bullet
        if (
          ((isTourDeForce || weaponId === 'operator' || weaponId === 'marshal') && adsZoomRef.current > 1) ||
          (isHeadhunter && me.headhunterAmmo <= 1 && snap.mode !== 'range' && adsZoomRef.current > 1)
        ) {
          setAdsZoom(1);
        }
      }
    },
    [sendReload, syncLocalSnapshotNow],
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

  // ==================== 3D ENGINE LIFECYCLE (MOUNTED FOR BOTH AGENT SELECT & COMBAT!) ====================

  const isIn3DCanvasPhase = snapshot !== null && snapshot.phase !== 'lobby';
  const isInAgentSelect = snapshot !== null && snapshot.phase === 'agent_select';
  const isInCombatHudPhase =
    snapshot !== null && snapshot.phase !== 'lobby' && snapshot.phase !== 'agent_select';

  useEffect(() => {
    if (!isIn3DCanvasPhase) {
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

    if (snapshotRef.current?.phase === 'agent_select') {
      engine.setShowcaseAgent(previewAgentRef.current);
    } else {
      engine.setShowcaseAgent(null);
    }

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
  }, [isIn3DCanvasPhase]);

  // Sync 3D rotating showcase agent seamlessly between Agent Select & Ascent Combat
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (isInAgentSelect) {
      engine.setShowcaseAgent(previewAgent);
    } else {
      engine.setShowcaseAgent(null);
    }
  }, [isInAgentSelect, previewAgent]);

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
    if (!isInCombatHudPhase) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(document.activeElement)) return;

      const snap = snapshotRef.current;
      if (!snap) return;

      // Esc safely dismisses Valorant overlays / ability / scope WITHOUT closing CyberNet PC!
      if (e.key === 'Escape') {
        if (showMap) {
          e.preventDefault();
          e.stopPropagation();
          setShowMap(false);
          return;
        }
        if (brimMapModeRef.current) {
          e.preventDefault();
          e.stopPropagation();
          setBrimMapMode(null);
          setEquippedAbility(null);
          return;
        }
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
          omenTpTargetRef.current = null;
          sovaChargeStartRef.current = null;
          return;
        }
        if (adsZoomRef.current > 1) {
          e.preventDefault();
          e.stopPropagation();
          setAdsZoom(1);
          valAudio.playScopeZoom(0);
          return;
        }
        return;
      }

      if (e.code === 'KeyM') {
        e.preventDefault();
        e.stopPropagation();
        setShowMap(true);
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

      if (
        buyMenuOpenRef.current ||
        omenMapModeRef.current ||
        brimMapModeRef.current ||
        snap.phase === 'match_end'
      ) {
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
      if (e.code === 'KeyM') setShowMap(false);
      if (e.code === 'Tab') {
        e.preventDefault();
        setTabScoreboard(false);
      }
      if (e.code === 'Digit4' || e.code === 'KeyF') {
        sendSpikeAction(false);
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (buyMenuOpenRef.current || omenMapModeRef.current || brimMapModeRef.current) return;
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

      engineRef.current?.feedMouseDelta(dx, dy);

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
    isInCombatHudPhase,
    releasePointerLock,
    showMap,
    sendCastAbility,
    sendReload,
    sendSpikeAction,
    sendSwitchWeapon,
  ]);

  // Canvas mouse down (LMB/RMB context-sensitive + pointer lock request + drag-aim fallback)
  const handleStageMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const snap = snapshotRef.current;
      if (
        !snap ||
        snap.phase === 'agent_select' ||
        snap.phase === 'lobby' ||
        buyMenuOpenRef.current ||
        omenMapModeRef.current ||
        brimMapModeRef.current ||
        snap.phase === 'match_end'
      ) {
        return;
      }

      const me = snap.participants.find((p) => p.id === myIdRef.current);
      if (!me) return;

      if (!me.alive) {
        if (e.button === 0) cycleSpectate();
        return;
      }

      if (!touchControlsRef.current && !pointerLockedRef.current && canvasRef.current?.requestPointerLock) {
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
            valAudio.playAbility('sova', 'bow_draw');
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
          if (me.agent === 'omen' && abSlot === 'C') {
            const tpTarget = omenTpTargetRef.current;
            if (tpTarget) {
              sendCastAbility('C', { targetX: tpTarget.x, targetZ: tpTarget.z });
            } else {
              sendCastAbility('C');
            }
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
            valAudio.playUi('hover');
            return;
          }
          if (me.agent === 'sage' && abSlot === 'C') {
            setSageWallRotated((prev) => !prev);
            valAudio.playUi('hover');
            return;
          }
          if (me.agent === 'sage' && abSlot === 'E') {
            sendCastAbility('E', { altFire: true });
            return;
          }
        }

        // Weapon secondary actions (Blade Storm volley, Chamber Tour De Force 2.5x/5x, Chamber Headhunter 1.5x, Operator, Marshal, ADS, Classic/Knife alt)
        if (me.bladeStormKnives > 0) {
          performShoot(true);
          return;
        }
        if (me.tourDeForceActive && me.tourDeForceAmmo > 0) {
          setAdsZoom((prev) => {
            const next = prev < 2.0 ? 2.5 : prev < 4.0 ? 5.0 : 1;
            valAudio.playScopeZoom(next >= 4.5 ? 2 : next >= 2.0 ? 1 : 0);
            return next;
          });
          return;
        }
        if (me.headhunterActive) {
          setAdsZoom((prev) => {
            const next = prev > 1.05 ? 1 : 1.5;
            valAudio.playScopeZoom(next > 1.05 ? 1 : 0);
            return next;
          });
          return;
        }
        const weaponId = getActiveWeaponId(me);
        const spec = VAL_WEAPONS[weaponId];
        if (weaponId === 'operator') {
          setAdsZoom((prev) => {
            const next = prev < 2.0 ? spec.adsZoom : prev < 4.0 ? spec.dualZoom : 1;
            valAudio.playScopeZoom(next >= 4.5 ? 2 : next >= 2.0 ? 1 : 0);
            return next;
          });
        } else if (spec.adsZoom > 1) {
          setAdsZoom((prev) => {
            const next = prev > 1.05 ? 1 : spec.adsZoom;
            valAudio.playScopeZoom(next > 1.05 ? 1 : 0);
            return next;
          });
        } else if (weaponId === 'classic' || weaponId === 'knife') {
          performShoot(true);
        }
      }
    },
    [cycleSpectate, performShoot, sendCastAbility],
  );

  // ==================== 60 FPS SIMULATION + PREDICTION + 3D RENDER LOOP ====================

  useEffect(() => {
    if (!isIn3DCanvasPhase && sessionModeRef.current !== 'local') return;

    let rafId = 0;
    let lastTime = performance.now();
    let lastUiSync = 0;

    const frame = (now: number) => {
      rafId = window.requestAnimationFrame(frame);
      const dtSec = clamp((now - lastTime) / 1000, 0.001, 0.05);
      lastTime = now;

      const activePhase = snapshotRef.current?.phase ?? null;
      const inShowcase = activePhase === 'agent_select';

      const keys = keysRef.current;
      const controlsBlocked =
        inShowcase ||
        buyMenuOpenRef.current ||
        omenMapModeRef.current !== null ||
        brimMapModeRef.current !== null;

      // Arrow-key look fallback + Touch dual-zone look with subtle touch-only aim assist
      if (!controlsBlocked) {
        const turnSpeed = 2.1 * sensitivityRef.current;
        if (keys.has('ArrowLeft')) predRef.current.yaw += turnSpeed * dtSec;
        if (keys.has('ArrowRight')) predRef.current.yaw -= turnSpeed * dtSec;
        if (keys.has('ArrowUp'))
          predRef.current.pitch = clamp(predRef.current.pitch + turnSpeed * 0.7 * dtSec, -1.46, 1.46);
        if (keys.has('ArrowDown'))
          predRef.current.pitch = clamp(predRef.current.pitch - turnSpeed * 0.7 * dtSec, -1.46, 1.46);

        const touchLook = consumeVirtualLookDelta();
        if (touchLook.dx !== 0 || touchLook.dy !== 0) {
          let aimScale = sensitivityRef.current * useDevice.getState().lookSensitivity;
          const snapAim = snapshotRef.current;
          const meAim = snapAim?.participants.find((p) => p.id === myIdRef.current);
          if (touchControlsRef.current && snapAim && meAim?.alive) {
            const lookDir = valAimToDirection(predRef.current.yaw, predRef.current.pitch);
            const eyeY =
              predRef.current.y + (predRef.current.crouch ? VAL_PLAYER_EYE_CROUCH : VAL_PLAYER_EYE_STAND);
            let bestDot = 0.992; // ~7.2 deg subtle mobile aim-assist cone
            let bestTarget: ValParticipantState | null = null;
            for (const other of snapAim.participants) {
              if (!other.alive || other.team === meAim.team) continue;
              const ox = other.x - predRef.current.x;
              const oy = other.y + 1.15 - eyeY;
              const oz = other.z - predRef.current.z;
              const d = Math.hypot(ox, oy, oz);
              if (d < 0.8 || d > 55) continue;
              const dot = (ox * lookDir.x + oy * lookDir.y + oz * lookDir.z) / d;
              if (dot > bestDot) {
                bestDot = dot;
                bestTarget = other;
              }
            }
            if (bestTarget) {
              aimScale *= 0.65;
              const tx = bestTarget.x - predRef.current.x;
              const ty = bestTarget.y + 1.15 - eyeY;
              const tz = bestTarget.z - predRef.current.z;
              const horiz = Math.max(0.001, Math.hypot(tx, tz));
              const desiredYaw = Math.atan2(-tx, -tz);
              const desiredPitch = Math.atan2(ty, horiz);
              let diffYaw = desiredYaw - predRef.current.yaw;
              while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
              while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
              predRef.current.yaw += diffYaw * 0.1;
              predRef.current.pitch = clamp(
                predRef.current.pitch + (desiredPitch - predRef.current.pitch) * 0.08,
                -1.46,
                1.46,
              );
            }
          }
          predRef.current.yaw -= touchLook.dx * aimScale;
          predRef.current.pitch = clamp(predRef.current.pitch - touchLook.dy * aimScale, -1.46, 1.46);
        }
      }

      const kbForward = controlsBlocked ? 0 : (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
      const kbRight = controlsBlocked ? 0 : (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
      const forward = controlsBlocked ? 0 : kbForward !== 0 ? kbForward : valTouchRef.current.forward;
      const right = controlsBlocked ? 0 : kbRight !== 0 ? kbRight : valTouchRef.current.right;
      const jump = !controlsBlocked && (keys.has('Space') || valTouchRef.current.jump);
      const crouch =
        !controlsBlocked &&
        (keys.has('ControlLeft') || keys.has('ControlRight') || valTouchRef.current.crouch);
      const walk =
        !controlsBlocked && (keys.has('ShiftLeft') || keys.has('ShiftRight') || valTouchRef.current.walk);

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
      } else if (sessionModeRef.current === 'online' && snapshotRef.current && !inShowcase) {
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
          const pred = predRef.current;
          const isLockedBySpike =
            (snap.spike.status === 'planting' && snap.spike.planterId === me.id) ||
            (snap.spike.status === 'defusing' && snap.spike.defuserId === me.id);
          const isChannelingUlt = me.omenUltTarget !== null;
          const isReforming = snap.now < me.phoenixReformUntil;
          const isChamberTping = me.chamberAnchor !== null && me.chamberAnchor.tpFinishAt > 0;
          const isShroudedChannel = me.shroudedStep !== null;
          const slowed = snap.now < me.slowUntil;
          const tagged = snap.now < me.taggedUntil;
          const dismissed = snap.now < me.dismissUntil;
          const stimmed = snap.now < me.stimBuffUntil;

          if (isLockedBySpike || isChannelingUlt || isReforming || isChamberTping) {
            pred.vx = 0;
            pred.vz = 0;
            pred.makingNoise = false;
          } else {
            const wSpec = VAL_WEAPONS[getActiveWeaponId(me)];
            let speed = wSpec.moveSpeed;
            if (crouch) speed *= 0.45;
            else if (walk) speed *= 0.56;
            if (slowed) speed *= 0.5;
            if (tagged) speed *= 0.38;
            if (isShroudedChannel) speed *= 0.2;
            if (dismissed) speed *= 1.3;
            if (stimmed) speed *= 1.15;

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

            if (jump && pred.grounded && !slowed && !isShroudedChannel) {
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

          if (now - lastNetInputSentRef.current >= 50) {
            lastNetInputSentRef.current = now;
            net.send('val:input', inputPacket);
          }
        }
      }

      const snap = snapshotRef.current;
      const me = snap?.participants.find((p) => p.id === myIdRef.current) ?? null;

      // Footstep Surface Foley (every 1.65m stride when running grounded)
      if (!inShowcase && snap && me && me.alive && predRef.current.grounded && !crouch && !walk) {
        const horizSpeed = Math.hypot(predRef.current.vx, predRef.current.vz);
        if (horizSpeed > 2.6) {
          strideDistRef.current += horizSpeed * dtSec;
          if (strideDistRef.current >= 1.65) {
            strideDistRef.current -= 1.65;
            const surface = detectFootstepSurface(
              predRef.current.x,
              predRef.current.y,
              predRef.current.z,
              snap,
              me,
            );
            valAudio.playFootstep(surface);
          }
        } else {
          strideDistRef.current = 0;
        }
      } else {
        strideDistRef.current = 0;
      }

      // Continuous automatic fire while holding LMB
      if (
        !inShowcase &&
        mouseDownLeftRef.current &&
        !controlsBlocked &&
        !equippedAbilityRef.current &&
        snap &&
        me &&
        me.alive &&
        me.bladeStormKnives <= 0 &&
        me.huntersFuryShots <= 0 &&
        !me.headhunterActive &&
        !me.tourDeForceActive &&
        me.shroudedStep === null &&
        me.omenUltTarget === null &&
        snap.now >= me.dismissUntil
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

      // Render 3D Engine (both during Agent Select 3D Showcase AND Ascent Combat!)
      let renderState: ValEngineRenderState | null = null;
      const engine = engineRef.current;
      if (engine && snap) {
        if (snap.phase === 'agent_select') {
          renderState = engine.render(dtSec);
        } else if (viewer) {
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
            omenTpTargetRef.current = { x: tx, z: tz };
            engine.setPreviewPlacement({
              kind: 'tp',
              x: tx,
              y: ty,
              z: tz,
              yaw: predRef.current.yaw,
            });
          } else {
            omenTpTargetRef.current = null;
            engine.setPreviewPlacement(null);
          }

          engine.syncSnapshot(snap, viewer.id, localOverride);
          renderState = engine.render(dtSec);
        }
      }

      // Sync React HUD / snapshot state at ~20 Hz (50ms) so UI stays crisp with zero React overhead
      if (now - lastUiSync >= 50) {
        lastUiSync = now;
        if (sessionModeRef.current === 'local' && snap) {
          setSnapshot(snap);
        }
        if (snap && viewer && snap.phase !== 'agent_select') {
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

          const simFlashAlpha =
            viewer.flashUntil > snap.now
              ? clamp(((viewer.flashUntil - snap.now) / 1500) * viewer.flashStrength, 0, 1)
              : 0;
          const simNearsightAlpha =
            viewer.nearsightUntil > snap.now ? clamp((viewer.nearsightUntil - snap.now) / 1800, 0, 1) : 0;

          let simInsideSmoke: 'jett' | 'omen' | 'brimstone' | null = null;
          let simSmokeMembraneAlpha = 0;
          const eyeY = vy + (viewer.crouch ? VAL_PLAYER_EYE_CROUCH : VAL_PLAYER_EYE_STAND);
          for (const s of snap.smokes) {
            if (snap.now < s.bloomAt) continue;
            const d = Math.hypot(vx - s.x, eyeY - (s.y + s.radius * 0.52), vz - s.z);
            if (s.style === 'solid' || s.kind === 'brimstone') {
              if (d <= s.radius + 0.35) {
                const solidAlpha = clamp((s.radius + 0.35 - d) / 0.7, 0, 1);
                if (solidAlpha >= simSmokeMembraneAlpha) {
                  simSmokeMembraneAlpha = solidAlpha;
                  simInsideSmoke = 'brimstone';
                }
              }
            } else {
              const wallDist = Math.abs(d - s.radius);
              if (wallDist < 0.72) {
                const wallAlpha = clamp(1 - wallDist / 0.72, 0, 1);
                if (wallAlpha > simSmokeMembraneAlpha) {
                  simSmokeMembraneAlpha = wallAlpha;
                  simInsideSmoke = s.kind;
                }
              }
              if (d <= s.radius && simInsideSmoke === null) {
                simInsideSmoke = s.kind;
              }
            }
          }

          let simOmenTpAlpha = 0;
          if (viewer.shroudedStep) {
            const stepDur = Math.max(1, viewer.shroudedStep.finishAt - viewer.shroudedStep.startedAt);
            const stepT = clamp((snap.now - viewer.shroudedStep.startedAt) / stepDur, 0, 1);
            simOmenTpAlpha = Math.sin(stepT * Math.PI * 0.85);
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
          const smokeMembraneAlpha =
            typeof rs?.smokeMembraneAlpha === 'number'
              ? Math.max(rs.smokeMembraneAlpha, simSmokeMembraneAlpha)
              : simSmokeMembraneAlpha;
          const omenTpAlpha =
            typeof rs?.omenTpAlpha === 'number' ? Math.max(rs.omenTpAlpha, simOmenTpAlpha) : simOmenTpAlpha;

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
            smokeMembraneAlpha,
            omenTpAlpha,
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
  }, [isIn3DCanvasPhase, performShoot, processSnapshotEvents]);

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

      {/* 2. Persistent Live 3D WebGL Canvas (Shared across Agent Select 3D Showcase & Ascent Combat!) */}
      {isIn3DCanvasPhase ? (
        <div
          ref={stageRef}
          className={`val-canvas-stage ${isInAgentSelect ? 'is-showcase' : ''}`}
          onMouseDown={handleStageMouseDown}
        >
          <canvas ref={canvasRef} aria-label="Đấu trường 3D VALORANT Ascent Biên Hòa" />
          {/* Mobile Dual-Zone 3D FPS Overlay (Strictly Touch-only, 0 Desktop impact) */}
          {touchControlsActive &&
          isInCombatHudPhase &&
          snapshot &&
          !buyMenuOpen &&
          !omenMapMode &&
          !brimMapMode ? (
            <div className="esports-touch-layer" data-testid="valorant-mobile-controls">
              <div
                className="esports-look-pad"
                aria-label="Vùng vuốt xoay tâm 3D Valorant"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (valTouchRef.current.lookPointerId !== null) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  valTouchRef.current.lookPointerId = e.pointerId;
                  valTouchRef.current.lastLookX = e.clientX;
                  valTouchRef.current.lastLookY = e.clientY;
                }}
                onPointerMove={(e) => {
                  if (valTouchRef.current.lookPointerId !== e.pointerId) return;
                  const dx = e.clientX - valTouchRef.current.lastLookX;
                  const dy = e.clientY - valTouchRef.current.lastLookY;
                  valTouchRef.current.lastLookX = e.clientX;
                  valTouchRef.current.lastLookY = e.clientY;
                  addVirtualLookDelta(dx * 0.0046, dy * 0.0038);
                }}
                onPointerUp={(e) => {
                  if (valTouchRef.current.lookPointerId === e.pointerId) {
                    valTouchRef.current.lookPointerId = null;
                  }
                }}
                onPointerCancel={(e) => {
                  if (valTouchRef.current.lookPointerId === e.pointerId) {
                    valTouchRef.current.lookPointerId = null;
                  }
                }}
              />

              <div className="esports-top-bar">
                {snapshot.phase === 'buy' || snapshot.mode === 'range' ? (
                  <button
                    type="button"
                    className="mobile-touch-btn mobile-touch-btn--amber"
                    style={{ height: 36, padding: '0 10px', borderRadius: 10, fontSize: '0.72rem' }}
                    onClick={() => setBuyMenuOpen((v) => !v)}
                  >
                    MUA [B]
                  </button>
                ) : null}
                <button
                  type="button"
                  className="mobile-touch-btn"
                  style={{ height: 36, padding: '0 9px', borderRadius: 10, fontSize: '0.72rem' }}
                  onClick={() => sendSwitchWeapon('primary')}
                >
                  Súng 1
                </button>
                <button
                  type="button"
                  className="mobile-touch-btn"
                  style={{ height: 36, padding: '0 9px', borderRadius: 10, fontSize: '0.72rem' }}
                  onClick={() => sendSwitchWeapon('secondary')}
                >
                  Lục 2
                </button>
                <button
                  type="button"
                  className="mobile-touch-btn"
                  style={{ height: 36, padding: '0 9px', borderRadius: 10, fontSize: '0.72rem' }}
                  onClick={() => sendSwitchWeapon('melee')}
                >
                  Dao 3
                </button>
              </div>

              <div className="esports-left-zone">
                <button
                  type="button"
                  className={`mobile-touch-btn mobile-touch-btn--round ${touchCrouch ? 'mobile-touch-btn--active' : ''}`}
                  style={{ width: 42, height: 42 }}
                  onClick={() => {
                    const next = !touchCrouch;
                    setTouchCrouch(next);
                    valTouchRef.current.crouch = next;
                  }}
                >
                  Ngồi
                </button>
                <VirtualJoystick
                  size="compact"
                  writeGlobalBus={false}
                  ariaLabel="Di chuyển FPS Valorant"
                  onChange={(x, y) => {
                    valTouchRef.current.right = x;
                    valTouchRef.current.forward = -y;
                  }}
                />
              </div>

              <div className="esports-right-cluster">
                <div className="esports-btn-row">
                  {(['C', 'Q', 'E', 'X'] as const).map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      className={`mobile-touch-btn mobile-touch-btn--round ${equippedAbility === slot ? 'mobile-touch-btn--active' : ''}`}
                      style={{ width: 40, height: 40, fontSize: '0.74rem' }}
                      onClick={() => {
                        triggerHaptic(14);
                        handleSelectAbility(slot);
                      }}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
                <div className="esports-btn-row">
                  <button
                    type="button"
                    className={`mobile-touch-btn mobile-touch-btn--round ${adsZoom > 1 ? 'mobile-touch-btn--active' : ''}`}
                    style={{ width: 44, height: 44 }}
                    onClick={() => setAdsZoom((z) => (z > 1 ? 1 : 1.35))}
                  >
                    ADS
                  </button>
                  <button
                    type="button"
                    className="mobile-touch-btn mobile-touch-btn--round"
                    style={{ width: 44, height: 44 }}
                    onClick={() => {
                      triggerHaptic(12);
                      sendReload();
                    }}
                  >
                    Nạp
                  </button>
                  <button
                    type="button"
                    className="mobile-touch-btn mobile-touch-btn--round"
                    style={{ width: 44, height: 44 }}
                    onPointerDown={() => {
                      valTouchRef.current.jump = true;
                    }}
                    onPointerUp={() => {
                      valTouchRef.current.jump = false;
                    }}
                    onPointerCancel={() => {
                      valTouchRef.current.jump = false;
                    }}
                  >
                    Nhảy
                  </button>
                  <button
                    type="button"
                    className="mobile-touch-btn mobile-touch-btn--round mobile-touch-btn--amber"
                    style={{ width: 44, height: 44 }}
                    onPointerDown={() => sendSpikeAction(true)}
                    onPointerUp={() => sendSpikeAction(false)}
                    onPointerCancel={() => sendSpikeAction(false)}
                  >
                    Spike
                  </button>
                  <button
                    type="button"
                    className="mobile-touch-btn mobile-touch-btn--primary mobile-touch-btn--danger"
                    style={{ minWidth: 66, height: 66 }}
                    aria-label="Bắn vũ khí"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      triggerHaptic(16);
                      if (equippedAbilityRef.current) {
                        sendCastAbility(equippedAbilityRef.current);
                      } else {
                        mouseDownLeftRef.current = true;
                        performShoot();
                      }
                    }}
                    onPointerUp={() => {
                      mouseDownLeftRef.current = false;
                    }}
                    onPointerCancel={() => {
                      mouseDownLeftRef.current = false;
                    }}
                  >
                    <strong>BẮN</strong>
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 3. Transparent Riot Agent Select Mounted Over Live 3D Rotating Agent Showcase */}
      {isInAgentSelect && snapshot ? (
        <ValorantAgentSelect
          snapshot={snapshot}
          myId={myId}
          onPickAgent={handlePickAgent}
          onLockAgent={handleLockAgent}
          onLeave={handleLeaveLobby}
          onPreviewAgent={setPreviewAgent}
        />
      ) : null}

      {/* 4. Full-Screen 3D Tactical HUD & Overlays */}
      {isInCombatHudPhase && snapshot ? (
        <>
          <ValorantHud
            snapshot={snapshot}
            myId={myId}
            expandedMap={showMap && !tabScoreboard && !buyMenuOpen && !omenMapMode && !brimMapMode}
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
            brimMapMode={brimMapMode}
            flashAlpha={hudFrame.flashAlpha}
            nearsightAlpha={hudFrame.nearsightAlpha}
            insideSmoke={hudFrame.insideSmoke}
            smokeMembraneAlpha={hudFrame.smokeMembraneAlpha}
            omenTpAlpha={hudFrame.omenTpAlpha}
            damageFlashAlpha={hudFrame.damageFlashAlpha}
            hitmarkerState={{
              alpha: hudFrame.hitmarkerAlpha,
              headshot: hudFrame.hitmarkerHeadshot,
            }}
            killEmblem={killEmblem}
            bannerNotice={bannerNotice}
            killFeed={killFeed}
            radioLines={radioLines}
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
            onBrimDeploySmokes={(targets) => {
              if (targets.length === 0) return;
              sendCastAbility('E', { targets });
            }}
            onBrimOrbitalSelect={(targetX, targetZ) => {
              sendCastAbility('X', { targetX, targetZ });
            }}
            onCancelBrimMap={() => {
              setBrimMapMode(null);
              setEquippedAbility(null);
            }}
            onCycleSpectate={cycleSpectate}
          />

          {/* [B] Buy Menu Armory Overlay */}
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

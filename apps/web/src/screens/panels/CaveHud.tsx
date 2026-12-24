import {
  CAVE_BASE_MAX_HP,
  CAVE_BIOMES,
  CAVE_CAMP_THEME,
  CAVE_COMBO,
  CAVE_DODGE,
  CAVE_MAX_FLOOR,
  CAVE_POTION,
  CAVE_RESOURCES,
  CAVE_WEAPONS,
  MARTIAL_SKILLS,
  RARITY_LABELS,
  SECRET_COOLDOWN_MS,
  swordStyle,
  canSelectCaveFloor,
  caveBiomeForFloor,
  caveDifficultyTierForFloor,
  caveSaleValue,
  getCaveBlessing,
  getCaveWeapon,
  unlockedCaveCheckpoints,
  type CaveActionMessage,
  type CaveBlessingId,
  type CaveEnemyKind,
  type CaveResource,
  type CaveWeapon,
  type MartialSkillId,
} from '@cozy/game-data';
import { useQueryClient } from '@tanstack/react-query';
import {
  Check,
  CornerUpLeft,
  ChevronsRight,
  CloudHail,
  Crown,
  DoorOpen,
  Droplets,
  Flame,
  Flower2,
  Footprints,
  FlaskConical,
  Gem,
  Hammer,
  Hand,
  Heart,
  HeartPulse,
  Keyboard,
  Lock,
  Map as MapIcon,
  Orbit,
  PackageOpen,
  Pickaxe,
  Shield,
  Skull,
  Sparkles,
  Sword,
  Swords,
  Trophy,
  Waves,
  Wind,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import { swordIcon } from '../../art/items';
import { useCave } from '../../game/cave-state';
import { net } from '../../game/net';
import { strikeNow } from '../../game/scenes';
import { newIdempotencyKey } from '../../lib/api';
import { triggerHaptic, useDevice } from '../../lib/device';
import { qk } from '../../lib/queries';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { Button, CoinIcon, ConfirmDialog, Modal } from '../../ui/primitives';
import { SdvShopBtn, SdvShopFrame } from './SdvShopShell';
import { PixelFxSprite } from '../../vfx/PixelFxSprite';
import { SkillKeybindModal } from './SkillKeybindModal';
import './cave.css';

const RESOURCE_SHORT_LABELS: Record<CaveResource, string> = {
  stone: 'Đá',
  iron: 'Sắt',
  crystal: 'Tinh thể',
  obsidian: 'Hắc diện',
  void_shard: 'Hư không',
};

const ENEMY_KIND_LABELS: Record<CaveEnemyKind, string> = {
  slime: 'Slime',
  bat: 'Dơi Hang',
  scorpion: 'Bọ Cạp',
  serpent: 'Mãng Xà',
  golem: 'Người Đá',
  colossus: 'Cự Nhân',
  mimic: 'Rương Quái',
  wraith: 'Oán Linh',
  hound: 'Ma Khuyển',
};

type ShopTab = 'forge' | 'map';

type PendingTrade =
  | { action: 'buy'; item: CaveWeapon; requestId: string }
  | { action: 'buy_potion'; quantity: number; requestId: string }
  | { action: 'sell'; requestId: string };

function hexColor(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

function formatMultiplier(multiplier: number): string {
  const fixed = multiplier.toFixed(2).replace(/\.?0+$/, '');
  return `×${fixed}`;
}

function sendCaveAction(msg: CaveActionMessage) {
  net.send('cave:action', msg);
}

function BlessingGlyph({ id, size = 16 }: { id: CaveBlessingId; size?: number }) {
  switch (id) {
    case 'lifesteal':
      return <Droplets size={size} aria-hidden="true" />;
    case 'swift_dodge':
      return <Wind size={size} aria-hidden="true" />;
    case 'crit_fury':
      return <Zap size={size} aria-hidden="true" />;
    case 'quartz_armor':
      return <Shield size={size} aria-hidden="true" />;
    case 'mana_storm':
      return <Orbit size={size} aria-hidden="true" />;
    case 'double_miner':
      return <Pickaxe size={size} aria-hidden="true" />;
  }
}

let caveServerClockOffsetMs = 0;

function caveEffectiveNow(): number {
  return Date.now() + caveServerClockOffsetMs;
}

/**
 * Isolated 100ms countdown hook used strictly by leaf cooldown widgets.
 * Starts its interval ONLY while `untilMs > caveEffectiveNow()` and clears immediately upon expiry,
 * eliminating 10Hz root re-renders of the full CaveHud tree during combat.
 */
function useLiveRemainingMs(untilMs: number): number {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (untilMs <= 0 || untilMs - caveEffectiveNow() <= 0) return;

    const id = window.setInterval(() => {
      setTick((t) => t + 1);
      if (untilMs - caveEffectiveNow() <= 0) {
        window.clearInterval(id);
      }
    }, 100);

    return () => window.clearInterval(id);
  }, [untilMs]);

  return untilMs > 0 ? Math.max(0, untilMs - caveEffectiveNow()) : 0;
}

/** One-shot expiry timer for short active status windows (guard / dodge invuln) without 10Hz polling. */
function useActiveUntil(untilMs: number): boolean {
  const [, setTick] = useState(0);

  useEffect(() => {
    const rem = untilMs - caveEffectiveNow();
    if (untilMs <= 0 || rem <= 0) return;
    const id = window.setTimeout(() => setTick((t) => t + 1), rem + 20);
    return () => window.clearTimeout(id);
  }, [untilMs]);

  return untilMs > 0 && untilMs > caveEffectiveNow();
}

const CaveGuardBadge = memo(function CaveGuardBadge({ guardUntil }: { guardUntil: number }) {
  const isGuarding = useActiveUntil(guardUntil);
  if (!isGuarding) return null;
  return (
    <em className="cave-guard-tag">
      <Shield size={10} aria-hidden="true" /> HỘ THÂN
    </em>
  );
});

const CaveComboCard = memo(function CaveComboCard({
  count,
  multiplier,
  expiresAt,
}: {
  count: number;
  multiplier: number;
  expiresAt: number;
}) {
  const [bumpKey, setBumpKey] = useState(0);
  const prevCountRef = useRef(0);

  useEffect(() => {
    if (count > prevCountRef.current && count > 0) {
      setBumpKey((k) => k + 1);
    }
    prevCountRef.current = count;
  }, [count]);

  const remainingMs = useLiveRemainingMs(count > 0 && expiresAt > 0 ? expiresAt : 0);
  const comboTimeLeftMs = expiresAt > 0 ? remainingMs : CAVE_COMBO.windowMs;
  const comboActive = count > 0 && (expiresAt <= 0 || comboTimeLeftMs > 0);
  if (!comboActive) return null;

  const comboTimerRatio = Math.max(0, Math.min(1, comboTimeLeftMs / CAVE_COMBO.windowMs));
  const comboTierLevel = multiplier >= 1.5 ? 4 : multiplier >= 1.35 ? 3 : multiplier >= 1.2 ? 2 : 1;

  return (
    <div
      key={bumpKey}
      className={`cave-combo-card tier-${comboTierLevel}`}
      role="status"
      aria-label={`Chuỗi liên kích ${count}, hệ số ${formatMultiplier(multiplier)}`}
    >
      <div className="cave-combo-main">
        <div className="cave-combo-hits">
          <strong className="tabular">{count}</strong>
          <span>COMBO</span>
        </div>
        <div className="cave-combo-mult">
          <b className="tabular">{formatMultiplier(multiplier)}</b>
          {multiplier >= 1.5 ? <span className="cave-combo-crit-tag">CHÍ MẠNG</span> : null}
        </div>
      </div>
      <div className="cave-combo-timer-track" aria-hidden="true">
        <div className="cave-combo-timer-fill" style={{ transform: `scaleX(${comboTimerRatio})` }} />
      </div>
    </div>
  );
});

const CaveKey = memo(function CaveKey({
  hint,
  name,
  icon: Icon,
  className = '',
  until = 0,
  span = 1,
  badge,
  dots,
  color,
  label,
  disabled,
  ...handlers
}: {
  /** The key on the keyboard. */
  hint: string;
  name: string;
  icon: LucideIcon;
  className?: string;
  /** When it can be used again, and how long the whole wait is. */
  until?: number;
  span?: number;
  badge?: string;
  /** How far the three-blow chain has come. */
  dots?: number | null;
  color?: string;
  label: string;
  disabled?: boolean;
} & Pick<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'onClick' | 'onPointerDown' | 'onPointerUp' | 'onPointerCancel'
>) {
  const left = useLiveRemainingMs(until);
  return (
    <button
      type="button"
      className={`${className} ${hint.length > 1 ? 'has-long-key' : ''}`}
      style={color ? ({ '--skill-color': color } as CSSProperties) : undefined}
      disabled={disabled || left > 0}
      aria-label={left > 0 ? `${label}, còn ${Math.ceil(left / 1000)} giây` : label}
      // Pressing must not take the focus, or the next Space would press the button again instead of striking.
      onMouseDown={(e) => e.preventDefault()}
      {...handlers}
    >
      {left > 0 ? (
        <>
          <i aria-hidden="true" style={{ transform: `scaleY(${Math.min(1, left / Math.max(1, span))})` }} />
          <b className="tabular" aria-hidden="true">
            {Math.ceil(left / 1000)}
          </b>
        </>
      ) : (
        <Icon size={19} aria-hidden="true" />
      )}
      {dots ? (
        <em className="cave-combo-dots" aria-hidden="true">
          {[1, 2, 3].map((step) => (
            <u key={step} className={step <= dots ? 'is-lit' : ''} />
          ))}
        </em>
      ) : null}
      {badge ? <em className="cave-key-badge tabular">{badge}</em> : null}
      <kbd aria-hidden="true">{hint}</kbd>
      <span aria-hidden="true">{name}</span>
    </button>
  );
});

const SKILL_ICONS: Record<MartialSkillId, LucideIcon> = {
  slash: Sword,
  wave: Waves,
  spin: Flower2,
  guard: Shield,
  bolt: ChevronsRight,
  rain: CloudHail,
  step: Footprints,
  heal: HeartPulse,
};

export function CaveHud() {
  const qc = useQueryClient();
  const state = useCave((s) => s.snapshot);
  const prompt = useCave((s) => s.prompt);
  const nearInteractable = useCave((s) => s.nearInteractable);
  const confirmAction = useCave((s) => s.confirmAction);
  const confirmReason = useCave((s) => s.confirmReason);
  const pendingNav = useCave((s) => s.pendingNav);
  const setConfirmAction = useCave((s) => s.setConfirmAction);
  const clearPendingNav = useCave((s) => s.clearPendingNav);
  const panel = useUi((s) => s.panel);
  const skillKeybinds = useUi((s) => s.skillKeybinds);
  const connected = useUi((s) => s.connection === 'online');
  const secretReadyAt = useUi((s) => s.secretReadyAt);
  const reducedMotion = useUi((s) => s.reducedMotion);
  const touchControlsActive = useDevice((s) => s.touchControlsActive);
  const autoAttackTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (autoAttackTimerRef.current !== null) window.clearInterval(autoAttackTimerRef.current);
    };
  }, []);

  const [keybindOpen, setKeybindOpen] = useState(false);
  const [campSkillsExpanded, setCampSkillsExpanded] = useState(false);
  const [blessingDismissedKey, setBlessingDismissedKey] = useState<string | null>(null);
  const [celebratingBlessing, setCelebratingBlessing] = useState<CaveBlessingId | null>(null);
  const prevResourceSigRef = useRef<string | null>(null);
  const prevPanelRef = useRef(panel);

  // Sync server clock offset without triggering any root state updates or 10Hz intervals.
  if (state?.combat?.now) {
    caveServerClockOffsetMs = state.combat.now - Date.now();
  }

  // Keep Backpack ores & wallet 100% in sync whenever Cave resources/coin change.
  const resourceSig = state
    ? `${state.account.coin}|${state.account.resources.stone}|${state.account.resources.iron}|${state.account.resources.crystal}|${state.account.resources.obsidian}|${state.account.resources.void_shard}`
    : null;
  useEffect(() => {
    if (!resourceSig) return;
    if (prevResourceSigRef.current !== null && prevResourceSigRef.current !== resourceSig) {
      void qc.invalidateQueries({ queryKey: ['backpack-ores'] });
      void qc.invalidateQueries({ queryKey: qk.me });
    }
    prevResourceSigRef.current = resourceSig;
  }, [resourceSig, qc]);

  // Re-sync CaveRoom RAM from Postgres after closing Backpack (e.g. if player sold ores via Balo while inside Hang Ngọc).
  useEffect(() => {
    const prev = prevPanelRef.current;
    prevPanelRef.current = panel;
    if (prev === 'backpack' && panel !== 'backpack' && connected) {
      sendCaveAction({ action: 'refresh' });
    }
  }, [panel, connected]);

  // Also listen for explicit cross-panel refresh broadcasts (e.g. Backpack selling ores).
  useEffect(() => {
    const onRefresh = () => {
      if (useUi.getState().connection === 'online') {
        sendCaveAction({ action: 'refresh' });
      }
    };
    window.addEventListener('cozy:cave-refresh', onRefresh);
    return () => window.removeEventListener('cozy:cave-refresh', onRefresh);
  }, []);

  // Clear temporary celebration burst after effect completes.
  useEffect(() => {
    if (!celebratingBlessing) return;
    const id = window.setTimeout(() => setCelebratingBlessing(null), reducedMotion ? 600 : 1050);
    return () => window.clearTimeout(id);
  }, [celebratingBlessing, reducedMotion]);

  const shrineChoices = state?.shrineChoices ?? null;
  const choicesKey = shrineChoices && shrineChoices.length > 0 ? shrineChoices.join('|') : '';
  const showBlessingModal = Boolean(choicesKey) && blessingDismissedKey !== choicesKey && !panel;

  useEffect(() => {
    useCave.getState().setBlessingOpen(showBlessingModal);
    return () => useCave.getState().setBlessingOpen(false);
  }, [showBlessingModal]);

  const handleChooseBlessing = useCallback(
    (id: CaveBlessingId) => {
      if (!connected) return;
      play('cave_loot');
      setCelebratingBlessing(id);
      sendCaveAction({ action: 'choose_blessing', blessing: id });
    },
    [connected],
  );

  const openCampModal = useCallback((tab: ShopTab) => {
    play('click');
    useCave.getState().setShopTab(tab);
    useUi.getState().setPanel('cave-shop');
  }, []);

  const keepCanvasFocus = useCallback((e: React.MouseEvent) => {
    // Prevent HUD clicks from stealing keyboard focus so Space always attacks instead of re-clicking buttons.
    e.preventDefault();
  }, []);

  if (!state) return null;

  const isCamp = state.floor === 0;
  const biome = state.biome ?? caveBiomeForFloor(state.floor);
  const difficultyTier = isCamp ? null : (state.difficultyTier ?? caveDifficultyTierForFloor(state.floor));
  const basicComboStep = !isCamp && state.comboStep ? state.comboStep : null;
  const weapon = getCaveWeapon(state.account.weapon);
  const secret = swordStyle(weapon.swordItemId)?.secret;
  const maxHp = Math.max(1, state.maxHp || CAVE_BASE_MAX_HP);
  const hpRatio = Math.max(0, Math.min(1, state.hp / maxHp));
  const isLowHp = state.hp > 0 && hpRatio < 0.3;
  const isMidHp = !isLowHp && hpRatio < 0.58;

  const energy = Math.max(0, Math.min(100, state.combat?.energy ?? 100));
  const energyRatio = energy / 100;
  const snapshotNow = state.combat?.now ?? caveEffectiveNow();
  const guardUntil = state.combat && state.combat.guardUntil > snapshotNow ? state.combat.guardUntil : 0;

  const aliveEnemies = state.enemies.filter((e) => e.hp > 0);
  const aliveCount = aliveEnemies.length;
  const eliteCount = aliveEnemies.filter((e) => e.isElite).length;
  const activeBlessings = state.activeBlessings ?? [];
  const clearedFloorsToday = state.clearedFloorsToday ?? [];
  const potions = state.account.potions ?? 0;
  const highestFloor = state.account.highestFloor ?? 0;

  const dodgeCooldownUntil =
    (state.dodgeCooldownUntil ?? 0) > snapshotNow ? (state.dodgeCooldownUntil ?? 0) : 0;
  const dodgeInvulnUntil = (state.dodgeInvulnUntil ?? 0) > snapshotNow ? (state.dodgeInvulnUntil ?? 0) : 0;
  const potionCooldownUntil =
    (state.potionCooldownUntil ?? 0) > snapshotNow ? (state.potionCooldownUntil ?? 0) : 0;
  const swiftDodge = activeBlessings.includes('swift_dodge');
  const isDead = state.hp <= 0;

  const combo = state.combo ?? { count: 0, multiplier: 1, label: '', expiresAt: 0 };

  const activeBoss = state.boss && state.boss.hp > 0 ? state.boss : null;
  const hudStyle = {
    '--cave-accent': isCamp ? CAVE_CAMP_THEME.accent : biome.palette.accent,
    '--cave-badge-bg': isCamp ? '#4b3617' : biome.palette.badgeBg,
    '--cave-badge-text': isCamp ? '#fde68a' : biome.palette.badgeText,
  } as CSSProperties;

  const eIsSkill = !isCamp && MARTIAL_SKILLS.some((s) => skillKeybinds[s.id] === 'E');
  const fIsSkill = !isCamp && MARTIAL_SKILLS.some((s) => skillKeybinds[s.id] === 'F');
  const interactKey = eIsSkill ? 'G' : 'E';
  const learnedSkillSet = new Set(state.combat?.learned ?? ['slash']);
  const learnedSkillCount = MARTIAL_SKILLS.filter((s) => learnedSkillSet.has(s.id)).length;
  const stopAutoAttack = () => {
    if (autoAttackTimerRef.current !== null) window.clearInterval(autoAttackTimerRef.current);
    autoAttackTimerRef.current = null;
  };
  const interact = () => {
    if (nearInteractable?.kind === 'exit' && (isCamp || state.cleared))
      setConfirmAction(isCamp ? 'exit_town' : 'retreat');
    else sendCaveAction({ action: 'interact' });
  };

  return (
    <div className={`cave-hud ${reducedMotion ? 'is-reduced-motion' : ''}`} style={hudStyle}>
      {/* TOP-LEFT: EXPEDITION STATUS CARD */}
      <section className="cave-status" aria-label="Trạng thái thám hiểm Hang Ngọc">
        <div className="cave-status-head">
          <span className="cave-biome-badge">
            <span>{isCamp ? 'Trạm Cửa Hang' : biome.name}</span>
          </span>
          <span className="cave-floor-pill tabular">
            {isCamp
              ? `Hôm nay ${clearedFloorsToday.length}/${CAVE_MAX_FLOOR}`
              : `TẦNG ${state.floor}/${CAVE_MAX_FLOOR}`}
          </span>
        </div>

        {/* HP Meter */}
        <div className={`cave-meter ${isLowHp ? 'is-low-hp' : ''}`}>
          <div className="cave-meter-row">
            <span className="cave-meter-label">
              <Heart size={13} className="cave-hp-icon" aria-hidden="true" />
              <span>Sinh lực</span>
              {isLowHp ? <em className="cave-low-tag">NGUY HIỂM</em> : null}
            </span>
            <strong className="tabular">
              {Math.max(0, Math.round(state.hp))}/{maxHp}
            </strong>
          </div>
          <div
            className="cave-bar-track"
            role="progressbar"
            aria-label="Máu"
            aria-valuenow={Math.max(0, Math.round(state.hp))}
            aria-valuemin={0}
            aria-valuemax={maxHp}
          >
            <div
              className={`cave-bar-fill cave-bar-hp ${isLowHp ? 'tone-danger' : isMidHp ? 'tone-warn' : 'tone-healthy'}`}
              style={{ transform: `scaleX(${hpRatio})` }}
            />
          </div>
        </div>

        {/* Energy Meter */}
        {state.combat ? (
          <div className="cave-meter cave-meter-energy">
            <div className="cave-meter-row">
              <span className="cave-meter-label">
                <Zap size={12} className="cave-en-icon" aria-hidden="true" />
                <span>Nội lực</span>
                {guardUntil > 0 ? <CaveGuardBadge guardUntil={guardUntil} /> : null}
              </span>
              <strong className="tabular">{Math.floor(energy)}/100</strong>
            </div>
            <div
              className="cave-bar-track cave-bar-track-sm"
              role="progressbar"
              aria-label="Nội lực"
              aria-valuenow={Math.floor(energy)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="cave-bar-fill cave-bar-energy"
                style={{ transform: `scaleX(${energyRatio})` }}
              />
            </div>
          </div>
        ) : null}

        {/* Equipped Weapon */}
        <div
          className="cave-weapon-strip"
          title={`+${weapon.damage} sát thương · ${weapon.passiveLabel} · ${Math.round(weapon.critChance * 100)}% chí mạng`}
        >
          <div className="cave-weapon-thumb" style={{ borderColor: hexColor(weapon.color) }}>
            <img
              src={swordIcon(weapon.swordItemId)}
              alt={weapon.name}
              className="pixel"
              width={22}
              height={22}
            />
          </div>
          <strong className="cave-weapon-name">{weapon.name}</strong>
          <span className="cave-weapon-stats tabular">+{weapon.damage}</span>
        </div>

        {/* Active Blessings */}
        {activeBlessings.length > 0 ? (
          <div className="cave-blessings-strip" aria-label="Cổ ngữ chúc phúc đang kích hoạt">
            {activeBlessings.map((bid) => {
              const b = getCaveBlessing(bid);
              if (!b) return null;
              return (
                <span
                  key={bid}
                  className="cave-blessing-chip"
                  style={{ '--chip-color': b.color } as CSSProperties}
                  title={`${b.name}: ${b.description}`}
                  aria-label={`${b.name}: ${b.description}`}
                >
                  <BlessingGlyph id={bid} size={12} />
                  <span>{b.shortLabel}</span>
                </span>
              );
            })}
          </div>
        ) : null}

        {/* What has been dug up so far; nothing dug up, nothing shown. */}
        {CAVE_RESOURCES.some((r) => state.account.resources[r.id]) ? (
          <div className="cave-resource-grid" aria-label="Khoáng sản đang mang">
            {CAVE_RESOURCES.filter((r) => state.account.resources[r.id]).map((r) => (
              <span key={r.id} title={`${r.name}, ${r.price} Xu một đơn vị`}>
                <i
                  className="cave-ore-dot"
                  style={{ backgroundColor: hexColor(r.color) }}
                  aria-hidden="true"
                />
                {RESOURCE_SHORT_LABELS[r.id]} <b className="tabular">{state.account.resources[r.id]}</b>
              </span>
            ))}
          </div>
        ) : null}

        {/* SAFE RETREAT / EXIT PILL: Tucked discreetly in top-left card footer, away from CỔNG HANG NGỌC & right-side combat clicks */}
        <div className="cave-status-foot">
          <button
            type="button"
            className={`cave-retreat-btn ${isCamp ? 'is-town' : ''}`}
            disabled={!connected}
            onMouseDown={keepCanvasFocus}
            aria-label={isCamp ? 'Rời Hang Ngọc về Thị Trấn' : 'Rút về Trạm Cửa Hang (có xác nhận)'}
            title={
              isCamp
                ? 'Rời Trạm Cửa Hang quay về Thị Trấn (có hộp thoại xác nhận)'
                : 'Rút lui về Trạm Cửa Hang (có hộp thoại xác nhận, giữ nguyên khoáng sản)'
            }
            onClick={() => {
              play('click');
              setConfirmAction(isCamp ? 'exit_town' : 'retreat');
            }}
          >
            <CornerUpLeft size={12} aria-hidden="true" />
            <span>{isCamp ? 'Về Thị Trấn' : 'Rút về Trạm'}</span>
          </button>
          {difficultyTier ? <span className="cave-difficulty">{difficultyTier.label}</span> : null}
        </div>
      </section>

      {/* TOP-CENTER: BOSS HEALTH BAR */}
      {activeBoss ? <BossHealthBar boss={activeBoss} floor={state.floor} /> : null}

      {/* TOP-RIGHT: FLOOR PROGRESS & COMBO COUNTER */}
      <aside className="cave-top-right" aria-label="Tiến độ tầng và chuỗi liên kích">
        <div className="cave-progress-card">
          {isCamp ? (
            <>
              <div className="cave-progress-head">
                <Trophy size={14} className="cave-gold-icon" aria-hidden="true" />
                <strong>Trạm Chuẩn Bị</strong>
              </div>
              <div className="cave-progress-lines">
                <div className="cave-progress-line">
                  <span>Kỷ lục sâu nhất</span>
                  <strong className="tabular">
                    Tầng {highestFloor}/{CAVE_MAX_FLOOR}
                  </strong>
                </div>
                <div className="cave-progress-line">
                  <span>Bình Huyết Ngọc</span>
                  <strong className="tabular">
                    {potions}/{CAVE_POTION.maxStack}
                  </strong>
                </div>
                <button
                  type="button"
                  className="cave-camp-skills-toggle"
                  aria-expanded={campSkillsExpanded}
                  title={MARTIAL_SKILLS.map(
                    (s) => `${learnedSkillSet.has(s.id) ? '✓' : '🔒'} ${s.name}`,
                  ).join(' · ')}
                  onMouseDown={keepCanvasFocus}
                  onClick={() => {
                    play('click');
                    setCampSkillsExpanded((v) => !v);
                  }}
                >
                  <span className="cave-camp-skills-label">
                    <Swords size={12} aria-hidden="true" />
                    <span>Chiêu Võ Đường</span>
                  </span>
                  <strong className="tabular">
                    {learnedSkillCount}/{MARTIAL_SKILLS.length}
                  </strong>
                </button>
                {campSkillsExpanded ? (
                  <div
                    className="cave-camp-skills-list"
                    role="region"
                    aria-label="Danh sách 8 chiêu Võ Đường"
                  >
                    {MARTIAL_SKILLS.map((s) => {
                      const has = learnedSkillSet.has(s.id);
                      return (
                        <div
                          key={s.id}
                          className={`cave-camp-skill-item ${has ? 'is-learned' : 'is-locked'}`}
                        >
                          <kbd>{skillKeybinds[s.id]}</kbd>
                          <span>{s.name}</span>
                          {has ? (
                            <Check size={11} aria-hidden="true" />
                          ) : (
                            <Lock size={10} aria-hidden="true" />
                          )}
                        </div>
                      );
                    })}
                    {learnedSkillCount < MARTIAL_SKILLS.length ? (
                      <small className="cave-camp-skills-tip">
                        Học miễn phí chiêu còn lại tại Đại hội Võ thuật (Thị trấn).
                      </small>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <>
              <div className="cave-progress-head">
                {state.clearedToday ? (
                  <>
                    <Check size={14} className="cave-ok-icon" aria-hidden="true" />
                    <strong className="is-cleared">Đã dọn hôm nay</strong>
                  </>
                ) : aliveCount > 0 ? (
                  <>
                    <Skull size={14} className="cave-enemy-icon" aria-hidden="true" />
                    <strong className="tabular">
                      Còn {aliveCount} quái{eliteCount > 0 ? ` · ${eliteCount} Tinh Anh` : ''}
                    </strong>
                  </>
                ) : (
                  <>
                    <Sparkles size={14} className="cave-ok-icon" aria-hidden="true" />
                    <strong className="is-cleared">Đã quét sạch tầng!</strong>
                  </>
                )}
              </div>

              <div className="cave-poi-list">
                {state.chest ? (
                  <div
                    className={`cave-poi-row ${
                      state.chest.opened ? 'is-done' : state.chest.unlocked ? 'is-ready-gold' : 'is-locked'
                    }`}
                  >
                    {state.chest.opened ? (
                      <Check size={12} aria-hidden="true" />
                    ) : state.chest.unlocked ? (
                      <PackageOpen size={12} aria-hidden="true" />
                    ) : (
                      <Lock size={12} aria-hidden="true" />
                    )}
                    <span>
                      {state.chest.opened
                        ? 'Rương kho báu · Đã mở'
                        : state.chest.unlocked
                          ? `Rương kho báu · Mở [${interactKey}]`
                          : 'Rương tầng · Đang khóa'}
                    </span>
                  </div>
                ) : null}

                <div className={`cave-poi-row ${state.cleared ? 'is-ready-biome' : 'is-locked'}`}>
                  {state.cleared ? (
                    <DoorOpen size={12} aria-hidden="true" />
                  ) : (
                    <Lock size={12} aria-hidden="true" />
                  )}
                  <span>
                    {state.cleared
                      ? state.floor === CAVE_MAX_FLOOR
                        ? `Cổng Khải Hoàn · Đã mở [${interactKey}]`
                        : `Cổng Tầng ${state.floor + 1} · Đã mở [${interactKey}]`
                      : 'Cổng kế · Hạ hết quái'}
                  </span>
                </div>
              </div>

              {choicesKey && blessingDismissedKey === choicesKey ? (
                <button
                  type="button"
                  className="cave-reopen-shrine"
                  onClick={() => {
                    play('pop');
                    setBlessingDismissedKey(null);
                  }}
                >
                  <Sparkles size={13} aria-hidden="true" />
                  <span>Chọn Cổ Ngữ Chúc Phúc</span>
                </button>
              ) : null}
            </>
          )}
        </div>

        {/* COMBO COUNTER (isolated timer leaf) */}
        {combo.count > 0 ? (
          <CaveComboCard count={combo.count} multiplier={combo.multiplier} expiresAt={combo.expiresAt} />
        ) : null}
      </aside>

      {/* FLOATING BLESSING ACQUIRED BURST */}
      {celebratingBlessing ? (
        <div className="cave-blessing-celebrate" role="status" aria-live="polite">
          <div className="cave-blessing-fx-anchor">
            <PixelFxSprite effect="collect-burst" scale={1.25} loop={false} />
          </div>
          {(() => {
            const b = getCaveBlessing(celebratingBlessing);
            if (!b) return null;
            return (
              <div className="cave-blessing-toast" style={{ '--chip-color': b.color } as CSSProperties}>
                <BlessingGlyph id={b.id} size={16} />
                <span>Đã khắc Cổ Ngữ · {b.name}</span>
              </div>
            );
          })()}
        </div>
      ) : null}

      {/* BOTTOM-CENTER: CONTEXT PROMPT + ACTION DOCK */}
      {!panel ? (
        <div className="cave-dock-wrap">
          {/* The keys below already say what they do; a line of words is only for what stands close by. */}
          {prompt && nearInteractable ? (
            <div className="cave-prompt" role="status">
              {prompt}
            </div>
          ) : null}
          <div className="cave-dock fight-bar" role="toolbar" aria-label="Thanh hành động Hang Ngọc">
            {isCamp ? (
              <>
                <button
                  type="button"
                  className="cave-act-btn is-primary"
                  disabled={!connected}
                  onClick={() => openCampModal('forge')}
                >
                  <Hammer size={17} aria-hidden="true" /> Lò Rèn & Bình Máu
                </button>
                <button
                  type="button"
                  className="cave-act-btn"
                  disabled={!connected}
                  onClick={() => openCampModal('map')}
                >
                  <MapIcon size={17} aria-hidden="true" /> Bản Đồ 6 Vùng
                </button>
                <button
                  type="button"
                  className="cave-act-btn"
                  disabled={!connected}
                  onClick={() => {
                    play('click');
                    useUi.getState().setPanel('shop-mystic');
                  }}
                >
                  <Sparkles size={17} aria-hidden="true" /> Tiệm Huyền Huyễn
                </button>
              </>
            ) : (
              <>
                <div className="cave-dock-group" role="group" aria-label="Hành động cơ bản">
                  <CaveKey
                    hint={fIsSkill ? 'Space' : 'F'}
                    name="Đánh"
                    label={fIsSkill ? 'Đánh thường (Space)' : 'Đánh thường (Space hoặc F)'}
                    icon={Swords}
                    className="cave-slot cave-slot-attack"
                    dots={basicComboStep}
                    disabled={!connected || isDead || Boolean(state.combat?.casting)}
                    onPointerDown={(e) => {
                      if (!touchControlsActive && e.pointerType !== 'touch') return;
                      triggerHaptic(14);
                      stopAutoAttack();
                      autoAttackTimerRef.current = window.setInterval(() => strikeNow('light'), 120);
                    }}
                    onPointerUp={stopAutoAttack}
                    onPointerCancel={stopAutoAttack}
                    onClick={() => strikeNow('light')}
                  />
                  <CaveKey
                    hint="K"
                    name="Đòn mạnh"
                    label="Đòn mạnh (K)"
                    icon={Hammer}
                    className="cave-slot"
                    disabled={!connected || isDead || Boolean(state.combat?.casting)}
                    onClick={() => strikeNow('heavy')}
                  />
                  {secret ? (
                    <CaveKey
                      hint="L"
                      name={`Bí kíp ${secret.name}`}
                      label={`Bí kíp ${secret.name} (L)`}
                      icon={Flame}
                      className="cave-slot cave-slot-secret"
                      until={secretReadyAt > Date.now() ? secretReadyAt + caveServerClockOffsetMs : 0}
                      span={SECRET_COOLDOWN_MS}
                      disabled={!connected || isDead || Boolean(state.combat?.casting)}
                      onClick={() => strikeNow('secret')}
                    />
                  ) : null}
                  <CaveKey
                    hint="Shift"
                    name="Lướt né"
                    label="Lướt né (Shift)"
                    icon={Wind}
                    className={`cave-slot cave-slot-dodge ${dodgeInvulnUntil ? 'is-active' : ''}`}
                    until={dodgeCooldownUntil}
                    span={swiftDodge ? CAVE_DODGE.cooldownMs * 0.65 : CAVE_DODGE.cooldownMs}
                    disabled={!connected || isDead}
                    onClick={() => sendCaveAction({ action: 'dodge' })}
                  />
                  <CaveKey
                    hint="H"
                    name={potions > 0 ? `Bình máu, hồi ${CAVE_POTION.healAmount} HP` : 'Hết bình máu'}
                    label={`Uống Bình Máu (H), còn ${potions} bình`}
                    icon={FlaskConical}
                    className="cave-slot cave-slot-potion"
                    badge={String(potions)}
                    until={potionCooldownUntil}
                    span={CAVE_POTION.cooldownMs}
                    disabled={!connected || isDead || state.hp >= maxHp || potions <= 0}
                    onClick={() => sendCaveAction({ action: 'potion', requestId: newIdempotencyKey() })}
                  />
                  <CaveKey
                    hint={interactKey}
                    name={nearInteractable?.label ?? 'Mở rương, đào quặng, qua cổng'}
                    label={`Tương tác (${interactKey})`}
                    icon={Hand}
                    className={`cave-slot cave-slot-interact ${nearInteractable ? 'is-highlight' : ''}`}
                    disabled={!connected}
                    onClick={interact}
                  />
                </div>
                {state.combat ? (
                  <div className="cave-skillbar" role="group" aria-label="Chiêu thức Võ Đường">
                    {MARTIAL_SKILLS.filter((skill) => learnedSkillSet.has(skill.id)).map((skill) => {
                      const combat = state.combat!;
                      const until = combat.cooldowns[skill.id] ?? 0;
                      const lacking = combat.energy < skill.energy;
                      return (
                        <CaveKey
                          key={skill.id}
                          hint={skillKeybinds[skill.id]}
                          name={`${skill.name} · ${lacking ? 'thiếu nội lực' : `${skill.energy} nội lực`}`}
                          label={`Phím ${skillKeybinds[skill.id]} · ${skill.name}`}
                          icon={SKILL_ICONS[skill.id]}
                          className={`cave-skill ${combat.casting === skill.id ? 'is-casting' : ''}`}
                          color={hexColor(skill.color)}
                          until={until > snapshotNow ? until : 0}
                          span={skill.cooldown}
                          disabled={!connected || isDead || lacking || Boolean(combat.casting)}
                          onClick={() => sendCaveAction({ action: 'cast', skill: skill.id })}
                        />
                      );
                    })}
                    {learnedSkillCount < MARTIAL_SKILLS.length ? (
                      <button
                        type="button"
                        className="cave-more-skills"
                        aria-label={`Còn ${MARTIAL_SKILLS.length - learnedSkillCount} chiêu chưa học`}
                        onMouseDown={keepCanvasFocus}
                        onClick={() =>
                          useUi.getState().toast({
                            kind: 'info',
                            title: `Còn ${MARTIAL_SKILLS.length - learnedSkillCount} chiêu chưa học`,
                            body: 'Học miễn phí ở Đại hội Võ thuật trong Thị trấn.',
                          })
                        }
                      >
                        <Lock size={16} aria-hidden="true" />
                        <kbd aria-hidden="true">+{MARTIAL_SKILLS.length - learnedSkillCount}</kbd>
                        <span aria-hidden="true">Học thêm chiêu ở Đại hội Võ thuật</span>
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </>
            )}
            {isCamp ? (
              <CaveKey
                hint="E"
                name={nearInteractable?.label ?? 'Tương tác'}
                label="Tương tác (E)"
                icon={Hand}
                className={`cave-slot cave-slot-interact ${nearInteractable ? 'is-highlight' : ''}`}
                disabled={!connected}
                onClick={interact}
              />
            ) : null}
            <button
              type="button"
              className="cave-keybind-btn"
              aria-label="Sửa phím dùng chiêu"
              onMouseDown={keepCanvasFocus}
              onClick={() => {
                play('click');
                setKeybindOpen(true);
              }}
            >
              <Keyboard size={17} aria-hidden="true" />
              <span aria-hidden="true">Đổi phím dùng chiêu</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* SAFE RETREAT / EXIT CONFIRMATION DIALOG (350ms arming guard prevents mid-fight misclick!) */}
      {confirmAction ? (
        <ConfirmDialog
          title={
            pendingNav?.title ??
            (confirmReason === 'floor18'
              ? 'Hoàn thành Hang Ngọc 18 Tầng!'
              : confirmAction === 'exit_town'
                ? 'Rời Hang Ngọc về Thị trấn?'
                : 'Rút về Trạm Cửa Hang?')
          }
          body={
            pendingNav?.body ??
            (confirmReason === 'floor18'
              ? state.chest && !state.chest.opened
                ? 'Bạn đã chinh phục đỉnh cao Tầng 18! Lưu ý: Rương Hư Không trên tầng vẫn chưa mở — hãy mở Rương & đào quặng trước khi trở về Trạm Cửa Hang nhé.'
                : 'Chúc mừng bạn đã chinh phục toàn bộ 18 Tầng Hang Ngọc! Trở về Trạm Cửa Hang để bán khoáng sản và rèn trang bị?'
              : confirmAction === 'exit_town'
                ? state.floor > 0
                  ? `Bạn đang ở Tầng ${state.floor}/${CAVE_MAX_FLOOR}. Rời Hang Ngọc lúc này sẽ hủy Cổ Ngữ Chúc Phúc và tiến độ giao tranh tầng hiện tại. Khoáng sản & Xu đã nhặt vẫn được giữ nguyên an toàn.`
                  : 'Bạn có chắc muốn rời Trạm Cửa Hang quay về Thị trấn Biên Hòa không? Khoáng sản của bạn vẫn có thể bán tại Balo hoặc khi quay lại Hang.'
                : `Bạn đang ở Tầng ${state.floor}/${CAVE_MAX_FLOOR}. Rút về Trạm Cửa Hang sẽ hồi đầy máu, giữ nguyên toàn bộ khoáng sản & Xu đã nhặt, nhưng sẽ hủy các Cổ Ngữ Chúc Phúc của chuyến đi này.`)
          }
          confirmLabel={
            pendingNav?.confirmLabel ??
            (confirmReason === 'floor18'
              ? 'Về Trạm Cửa Hang'
              : confirmAction === 'exit_town'
                ? 'Về Thị trấn'
                : 'Rút về Cửa Hang')
          }
          danger={confirmAction === 'retreat' || Boolean(pendingNav) || state.floor > 0}
          guardDelayMs={350}
          onClose={() => clearPendingNav()}
          onConfirm={() => {
            if (pendingNav) {
              const run = pendingNav.run;
              clearPendingNav();
              useUi.getState().setPanel(null);
              run();
              return;
            }
            const action = confirmAction;
            setConfirmAction(null);
            if (action === 'exit_town') {
              if (net.isConnected()) {
                sendCaveAction({ action: 'exit_town' });
              } else {
                void net.goTown('cave');
              }
            } else {
              sendCaveAction({ action: 'retreat' });
            }
          }}
        />
      ) : null}

      {/* ROGUELITE BLESSING PICKER MODAL (3 CARDS) */}
      {showBlessingModal && shrineChoices ? (
        <BlessingPickerModal
          choices={shrineChoices}
          floor={state.floor}
          connected={connected}
          reducedMotion={reducedMotion}
          onChoose={handleChooseBlessing}
          onDismiss={() => setBlessingDismissedKey(choicesKey)}
        />
      ) : null}

      <SkillKeybindModal open={keybindOpen} mode="cave" onClose={() => setKeybindOpen(false)} />
    </div>
  );
}

function BossHealthBar({
  boss,
  floor,
}: {
  boss: NonNullable<ReturnType<typeof useCave.getState>['snapshot']>['boss'];
  floor: number;
}) {
  if (!boss) return null;
  const maxHp = Math.max(1, boss.maxHp);
  const ratio = Math.max(0, Math.min(1, boss.hp / maxHp));
  const pct = Math.ceil(ratio * 100);
  const isFinalBoss = floor === CAVE_MAX_FLOOR;
  const isEnraged = boss.enraged || boss.phase >= 2;
  const phaseMarks = boss.maxPhases === 3 ? [35, 65] : boss.maxPhases === 2 ? [50] : [];

  return (
    <section
      className={`cave-boss-bar ${isFinalBoss ? 'is-final-boss' : ''} ${isEnraged ? 'is-enraged' : ''}`}
      aria-label={`Thanh máu Boss ${boss.name}`}
    >
      <div className="cave-boss-head">
        <div className="cave-boss-identity">
          <span className="cave-boss-crest" aria-hidden="true">
            {isFinalBoss ? <Crown size={15} /> : <Flame size={15} />}
          </span>
          <div className="cave-boss-titles">
            <strong>{boss.name}</strong>
            <span>{boss.title}</span>
          </div>
        </div>
        <span className={`cave-boss-phase ${isEnraged ? 'is-furious' : ''}`}>
          Giai đoạn {boss.phase}/{boss.maxPhases}
          {isEnraged ? ' · CUỒNG NỘ' : ''}
        </span>
      </div>

      <div
        className="cave-boss-track"
        role="progressbar"
        aria-label={`Máu Boss ${boss.name}`}
        aria-valuenow={Math.max(0, Math.round(boss.hp))}
        aria-valuemin={0}
        aria-valuemax={maxHp}
      >
        <div className="cave-boss-trail" style={{ transform: `scaleX(${ratio})` }} />
        <div className="cave-boss-fill" style={{ transform: `scaleX(${ratio})` }} />
        {phaseMarks.map((mark) => (
          <span key={mark} className="cave-boss-notch" style={{ left: `${mark}%` }} aria-hidden="true" />
        ))}
      </div>

      {boss.skillLabel ? (
        <div className="cave-boss-skill-callout" role="status" aria-live="polite">
          <span>⚠ {boss.skillLabel.toLocaleUpperCase('vi-VN')}!</span>
        </div>
      ) : null}

      <div className="cave-boss-foot tabular">
        <span>
          {Math.max(0, Math.round(boss.hp)).toLocaleString('vi-VN')} / {maxHp.toLocaleString('vi-VN')} HP
        </span>
        <strong>{pct}%</strong>
      </div>
    </section>
  );
}

function BlessingPickerModal({
  choices,
  floor,
  connected,
  reducedMotion,
  onChoose,
  onDismiss,
}: {
  choices: CaveBlessingId[];
  floor: number;
  connected: boolean;
  reducedMotion: boolean;
  onChoose: (id: CaveBlessingId) => void;
  onDismiss: () => void;
}) {
  const modalRef = useRef<HTMLDivElement>(null);
  const [pickedId, setPickedId] = useState<CaveBlessingId | null>(null);

  const selectChoice = useCallback(
    (id: CaveBlessingId) => {
      if (!connected || pickedId) return;
      setPickedId(id);
      onChoose(id);
    },
    [connected, pickedId, onChoose],
  );

  // Capture-phase keyboard handler so 1 / 2 / 3 pick blessings instead of casting martial skills.
  useEffect(() => {
    useUi.getState().incModalCount();
    const firstCard = modalRef.current?.querySelector<HTMLButtonElement>('.cave-blessing-card');
    firstCard?.focus();

    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.matches('input, textarea, select') || target.isContentEditable)) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onDismiss();
        return;
      }

      if (e.key === '1' || e.key === '2' || e.key === '3') {
        const idx = Number(e.key) - 1;
        const choice = choices[idx];
        if (choice) {
          e.preventDefault();
          e.stopPropagation();
          selectChoice(choice);
        }
      }
    };

    window.addEventListener('keydown', onKey, true);
    return () => {
      useUi.getState().decModalCount();
      window.removeEventListener('keydown', onKey, true);
    };
  }, [choices, onDismiss, selectChoice]);

  return createPortal(
    <div
      className={`cave-blessing-backdrop backdrop ${reducedMotion ? 'is-reduced-motion' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <div
        ref={modalRef}
        className="cave-blessing-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cave-blessing-title"
        tabIndex={-1}
      >
        <div className="cave-blessing-header">
          <div className="cave-blessing-emblem">
            <div className="cave-blessing-sunburst" aria-hidden="true">
              <PixelFxSprite effect="sunburst" scale={0.76} loop />
            </div>
            <div className="cave-blessing-crest">
              <Sparkles size={24} aria-hidden="true" />
            </div>
          </div>
          <h2 id="cave-blessing-title">Chọn Cổ Ngữ Chúc Phúc · Tầng {floor}</h2>
          <p>
            Chọn 1 cổ ngữ cường hóa suốt chuyến thám hiểm này. Nhấn phím <kbd>1</kbd> <kbd>2</kbd>{' '}
            <kbd>3</kbd> hoặc click vào thẻ bài.
          </p>
          <button
            type="button"
            className="cave-blessing-close"
            aria-label="Tạm đóng chọn cổ ngữ (Esc)"
            onClick={onDismiss}
          >
            <X size={18} />
          </button>
        </div>

        <div className="cave-blessing-grid">
          {choices.map((id, idx) => {
            const blessing = getCaveBlessing(id);
            if (!blessing) return null;
            const isPicked = pickedId === id;

            return (
              <button
                key={id}
                type="button"
                className={`cave-blessing-card ${isPicked ? 'is-picked' : ''}`}
                style={
                  {
                    '--blessing-color': blessing.color,
                    '--stagger-index': idx,
                  } as CSSProperties
                }
                disabled={!connected || Boolean(pickedId)}
                onClick={() => selectChoice(id)}
              >
                <div className="cave-blessing-card-top">
                  <kbd>{idx + 1}</kbd>
                  <span className="cave-blessing-short">{blessing.shortLabel}</span>
                </div>

                <div className="cave-blessing-medallion">
                  <BlessingGlyph id={id} size={28} />
                  {isPicked ? (
                    <span className="cave-blessing-card-burst" aria-hidden="true">
                      <PixelFxSprite effect="collect-burst" scale={0.9} loop={false} />
                    </span>
                  ) : null}
                </div>

                <h3>{blessing.name}</h3>
                <p>{blessing.description}</p>

                <span className="cave-blessing-cta">
                  {isPicked ? 'Đang khắc ấn…' : `Khắc Cổ Ngữ [${idx + 1}]`}
                </span>
              </button>
            );
          })}
        </div>

        <div className="cave-blessing-foot">
          <button type="button" className="cave-blessing-later" onClick={onDismiss}>
            Để sau (Esc)
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function CaveShop({
  initialTab,
  onClose,
  embedded = false,
}: {
  initialTab: ShopTab;
  onClose: () => void;
  embedded?: boolean;
}) {
  const state = useCave((s) => s.snapshot);
  const connected = useUi((s) => s.connection === 'online');
  const [tab, setTab] = useState<ShopTab>(initialTab);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [messageTone, setMessageTone] = useState<'info' | 'ok' | 'err'>('info');
  const pending = useRef<PendingTrade | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const qc = useQueryClient();

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Refresh CaveRoom account from Postgres whenever Lò Rèn opens so Backpack sales are immediately reflected.
  useEffect(() => {
    if (connected) {
      sendCaveAction({ action: 'refresh' });
    }
  }, [connected]);

  useEffect(() => {
    const off = net.onRoomMessage<{ ok: boolean; message?: string }>('cave:trade', (result) => {
      clearTimeout(timer.current);
      setBusy(false);
      pending.current = null;
      if (result.ok) {
        play('coin');
        setMessageTone('ok');
        const text = result.message ?? 'Giao dịch thành công!';
        setMessage(text);
        useUi.getState().toast({ kind: 'reward', title: text });
        useUi.getState().reactNpcDialogue(`Keng! ${text} — xuống hang nhớ giữ nhịp né đòn nhé!`, 'excited');
        void qc.invalidateQueries({ queryKey: qk.me });
        void qc.invalidateQueries({ queryKey: ['backpack-ores'] });
      } else {
        play('error');
        setMessageTone('err');
        const text = result.message ?? 'Giao dịch thất bại.';
        setMessage(text);
        useUi.getState().toast({ kind: 'error', title: 'Giao dịch Lò Rèn thất bại', body: text });
        useUi.getState().reactNpcDialogue(`Hừm... ${text}`, 'thinking');
      }
    });
    return () => {
      off();
      clearTimeout(timer.current);
    };
  }, [qc]);

  if (!state) return null;

  const currentWeaponIdx = CAVE_WEAPONS.findIndex((w) => w.id === state.account.weapon);
  const totalOreValue = caveSaleValue(state.account.resources);
  const potions = state.account.potions ?? 0;
  const potionSpace = Math.max(0, CAVE_POTION.maxStack - potions);
  const bulkQty = Math.min(3, potionSpace);
  const highestFloor = state.account.highestFloor ?? 0;
  const unlockedCheckpoints = unlockedCaveCheckpoints(highestFloor);
  const clearedSet = new Set(state.clearedFloorsToday ?? []);

  function runTrade(kind: 'buy' | 'buy_potion' | 'sell', extra?: { item?: CaveWeapon; quantity?: number }) {
    if (busy || !connected) return;
    const old = pending.current;
    let request: PendingTrade;

    if (kind === 'buy' && extra?.item) {
      request =
        old?.action === 'buy' && old.item === extra.item
          ? old
          : { action: 'buy', item: extra.item, requestId: newIdempotencyKey() };
    } else if (kind === 'buy_potion') {
      const qty = Math.max(1, extra?.quantity ?? 1);
      request =
        old?.action === 'buy_potion' && old.quantity === qty
          ? old
          : { action: 'buy_potion', quantity: qty, requestId: newIdempotencyKey() };
    } else {
      request = old?.action === 'sell' ? old : { action: 'sell', requestId: newIdempotencyKey() };
    }

    pending.current = request;
    setBusy(true);
    setMessageTone('info');
    setMessage('Đang xử lý giao dịch…');
    sendCaveAction(request);

    timer.current = setTimeout(() => {
      setBusy(false);
      setMessageTone('err');
      setMessage('Chưa nhận phản hồi từ máy chủ. Bấm lại để thử cùng giao dịch.');
    }, 7000);
  }

  function teleportToFloor(floor: number) {
    if (!connected || state?.floor !== 0) return;
    if (!canSelectCaveFloor(floor, highestFloor)) return;
    play('pop');
    sendCaveAction({ action: 'select_floor', floor });
    onClose();
  }

  if (embedded) {
    return (
      <SdvShopFrame
        icon={<Hammer size={16} />}
        title="Lò Rèn & Bản Đồ Hang Ngọc"
        headTabs={
          <div
            className="sdv-head-tabs"
            role="tablist"
            aria-label="Chức năng Trạm Cửa Hang"
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault();
                play('click');
                setTab((prev) => (prev === 'forge' ? 'map' : 'forge'));
              }
            }}
          >
            <button
              type="button"
              role="tab"
              id="cave-tab-forge"
              aria-selected={tab === 'forge'}
              aria-controls="cave-panel-forge"
              className="sdv-head-tab"
              onClick={() => {
                play('click');
                setTab('forge');
              }}
            >
              <Hammer size={13} aria-hidden="true" /> Lò Rèn &amp; Bình Máu
            </button>
            <button
              type="button"
              role="tab"
              id="cave-tab-map"
              aria-selected={tab === 'map'}
              aria-controls="cave-panel-map"
              className="sdv-head-tab"
              onClick={() => {
                play('click');
                setTab('map');
              }}
            >
              <MapIcon size={13} aria-hidden="true" /> Bản Đồ 6 Vùng
            </button>
          </div>
        }
        wallets={
          <>
            <span className="sdv-meta-pill tabular" title="Bình Huyết Ngọc trong túi">
              <FlaskConical size={12} aria-hidden="true" /> {potions}/{CAVE_POTION.maxStack} Bình
            </span>
            <span className="sdv-wallet-pill tabular" title="Số dư Coin hiện có">
              <CoinIcon size={13} /> {state.account.coin.toLocaleString('vi-VN')} Xu
            </span>
          </>
        }
      >
        {tab === 'forge' ? (
          <div
            role="tabpanel"
            id="cave-panel-forge"
            aria-labelledby="cave-tab-forge"
            className="stack"
            style={{ gap: 8 }}
          >
            <div className="sdv-potion-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <span className="sdv-slot is-sm r-rare" aria-hidden="true">
                  <FlaskConical size={20} color="#0369a1" />
                </span>
                <div>
                  <strong style={{ fontSize: 13 }}>
                    {CAVE_POTION.name} ({potions}/{CAVE_POTION.maxStack})
                  </strong>
                  <div style={{ fontSize: 11.5, color: '#6e4a2f' }}>
                    Hồi +{CAVE_POTION.healAmount} HP khi chiến đấu (phím H) · {CAVE_POTION.price} Coin/bình
                  </div>
                </div>
              </div>
              <div className="sdv-tabs">
                <SdvShopBtn
                  size="xs"
                  variant="secondary"
                  disabled={busy || !connected || potionSpace < 1 || state.account.coin < CAVE_POTION.price}
                  onClick={() => runTrade('buy_potion', { quantity: 1 })}
                >
                  +1 Bình ({CAVE_POTION.price} C)
                </SdvShopBtn>
                {bulkQty > 1 ? (
                  <SdvShopBtn
                    size="xs"
                    variant="buy"
                    disabled={busy || !connected || state.account.coin < CAVE_POTION.price * bulkQty}
                    onClick={() => runTrade('buy_potion', { quantity: bulkQty })}
                  >
                    +{bulkQty} Bình ({CAVE_POTION.price * bulkQty} C)
                  </SdvShopBtn>
                ) : null}
              </div>
            </div>

            <div className="sdv-section-label">
              <span>Lò Rèn 6 Thanh Kiếm</span>
              <span>Trang bị ngay · Đồng bộ ngoại hình</span>
            </div>

            <div className="sdv-grid-2">
              {CAVE_WEAPONS.map((w, index) => {
                const isEquipped = index === currentWeaponIdx;
                const isOwned = index < currentWeaponIdx;
                const canAfford = state.account.coin >= w.price;

                return (
                  <article
                    key={w.id}
                    className={`sdv-tile ${isEquipped ? 'is-equipped' : isOwned ? 'is-owned' : ''}`}
                  >
                    <div className={`sdv-slot is-sm r-${w.rarity}`}>
                      <img src={swordIcon(w.swordItemId)} alt={w.name} className="pixel" />
                    </div>
                    <div className="sdv-tile-body">
                      <div className="sdv-row-title">
                        <span>{w.name}</span>
                        <span className="sdv-tag is-neutral">{RARITY_LABELS[w.rarity]}</span>
                      </div>
                      <div className="sdv-tags">
                        <span className="sdv-tag is-gold">+{w.damage} Sát thương</span>
                        <span className="sdv-tag is-epic">{Math.round(w.critChance * 100)}% Chí mạng</span>
                      </div>
                      <p className="sdv-row-desc">{w.passiveLabel}</p>
                      <div className="sdv-tile-foot">
                        <SdvShopBtn
                          size="xs"
                          block
                          variant={isEquipped ? 'ghost' : isOwned ? 'equip' : canAfford ? 'buy' : 'ghost'}
                          disabled={busy || !connected || isEquipped || (!isOwned && !canAfford)}
                          onClick={() => runTrade('buy', { item: w.id })}
                        >
                          {isEquipped
                            ? '✓ Đang trang bị'
                            : isOwned
                              ? 'Trang bị lại (Miễn phí)'
                              : `Rèn · ${w.price.toLocaleString('vi-VN')} Coin`}
                        </SdvShopBtn>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            <div className="sdv-section-label">
              <span>Thu Mua 5 Loại Quặng</span>
              <span className="tabular">Tổng giá trị: {totalOreValue.toLocaleString('vi-VN')} Coin</span>
            </div>

            <div className="sdv-ore-bar">
              <div className="sdv-ore-chips">
                {CAVE_RESOURCES.map((r) => {
                  const qty = state.account.resources[r.id] ?? 0;
                  const sub = qty * r.price;
                  return (
                    <div key={r.id} className="sdv-ore-chip">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                        <span
                          className="cave-ore-gem"
                          style={{ backgroundColor: hexColor(r.color) }}
                          aria-hidden="true"
                        >
                          <Gem size={10} />
                        </span>
                        <strong
                          style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                        >
                          {r.name}
                        </strong>
                      </span>
                      <span className="tabular" style={{ whiteSpace: 'nowrap' }}>
                        ×{qty} ({sub.toLocaleString('vi-VN')})
                      </span>
                    </div>
                  );
                })}
              </div>
              <SdvShopBtn
                block
                variant={totalOreValue > 0 ? 'reward' : 'ghost'}
                loading={busy && pending.current?.action === 'sell'}
                disabled={busy || !connected || totalOreValue <= 0}
                onClick={() => runTrade('sell')}
              >
                {totalOreValue > 0
                  ? `Bán tất cả 5 loại quặng · Nhận ${totalOreValue.toLocaleString('vi-VN')} Coin`
                  : 'Chưa có quặng trong túi để bán'}
              </SdvShopBtn>
            </div>

            <p role="status" className={`sdv-status-note tone-${message ? messageTone : 'info'}`}>
              {message || 'Kiếm Tập Sự và 2 Bình Huyết Ngọc đầu tiên được cấp sẵn cho mỗi chuyến thám hiểm.'}
            </p>
          </div>
        ) : (
          <div
            role="tabpanel"
            id="cave-panel-map"
            aria-labelledby="cave-tab-map"
            className="stack"
            style={{ gap: 8 }}
          >
            <div className="sdv-section-label">
              <span>
                <Trophy size={13} aria-hidden="true" /> Kỷ lục sâu nhất: Tầng {highestFloor}/{CAVE_MAX_FLOOR}
              </span>
              <span>
                <Check size={13} aria-hidden="true" /> Đã dọn hôm nay: {clearedSet.size}/{CAVE_MAX_FLOOR} tầng
              </span>
            </div>

            <div className="sdv-grid-2">
              {CAVE_BIOMES.map((biome) => {
                const cpUnlocked = unlockedCheckpoints.includes(biome.checkpointFloor);
                const recWeapon = getCaveWeapon(biome.recommendedWeapon);
                const primaryRes = CAVE_RESOURCES.find((r) => r.id === biome.primaryResource);
                const floors = [biome.floorStart, biome.floorStart + 1, biome.floorEnd];
                const clearedInBiome = floors.filter((f) => clearedSet.has(f)).length;

                return (
                  <article key={biome.id} className={`sdv-tile ${cpUnlocked ? 'is-ready' : 'is-locked'}`}>
                    <div className="sdv-tile-body">
                      <div className="sdv-tile-head">
                        <span
                          className="sdv-tag"
                          style={{ backgroundColor: biome.palette.badgeBg, color: biome.palette.badgeText }}
                        >
                          Vùng {biome.index} · T{biome.floorStart}–{biome.floorEnd}
                        </span>
                        <span className="sdv-tag is-neutral">{clearedInBiome}/3 hôm nay</span>
                      </div>
                      <strong className="sdv-row-title">{biome.name}</strong>
                      <p className="sdv-row-desc">{biome.subtitle}</p>
                      <div className="sdv-tags">
                        {biome.bossFloor && biome.bossName ? (
                          <span className="sdv-tag is-gold">
                            <Crown size={10} /> T{biome.bossFloor}: {biome.bossName}
                          </span>
                        ) : null}
                        <span className="sdv-tag is-neutral">Khuyên: {recWeapon.name}</span>
                        {primaryRes ? <span className="sdv-tag is-sky">{primaryRes.name}</span> : null}
                      </div>
                      <div
                        className="cave-floor-pills"
                        role="group"
                        aria-label={`Chọn tầng trong ${biome.name}`}
                      >
                        {floors.map((f) => {
                          const canJump = state.floor === 0 && canSelectCaveFloor(f, highestFloor);
                          const isDone = clearedSet.has(f);
                          const isBossFloor = biome.bossFloor === f;
                          return (
                            <button
                              key={f}
                              type="button"
                              className={`cave-floor-btn tabular ${isDone ? 'is-done' : ''} ${isBossFloor ? 'is-boss' : ''}`}
                              disabled={!connected || !canJump}
                              onClick={() => teleportToFloor(f)}
                            >
                              {isDone ? (
                                <Check size={11} />
                              ) : isBossFloor ? (
                                <Crown size={11} />
                              ) : !canJump ? (
                                <Lock size={10} />
                              ) : null}
                              <span>T{f}</span>
                            </button>
                          );
                        })}
                      </div>
                      <div className="sdv-tile-foot">
                        <SdvShopBtn
                          size="xs"
                          block
                          variant={cpUnlocked ? 'buy' : 'ghost'}
                          disabled={!connected || !cpUnlocked || state.floor !== 0}
                          onClick={() => teleportToFloor(biome.checkpointFloor)}
                        >
                          {cpUnlocked ? (
                            <>
                              <DoorOpen size={12} /> Dịch chuyển mốc T{biome.checkpointFloor}
                            </>
                          ) : (
                            <>
                              <Lock size={12} /> Dọn T{biome.checkpointFloor - 1} để mở
                            </>
                          )}
                        </SdvShopBtn>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </SdvShopFrame>
    );
  }

  return (
    <Modal
      embedded={embedded}
      title="Trạm Rèn & Bản Đồ Hang Ngọc"
      description="Rèn 6 thanh thần kiếm, tiếp tế Bình Huyết Ngọc, bán quặng và dịch chuyển nhanh đến 6 vùng sinh thái."
      onClose={onClose}
      width={780}
    >
      {/* Top Summary & Tab Bar */}
      <div className="cave-modal-bar">
        <div
          className="tabs"
          role="tablist"
          aria-label="Chức năng Trạm Cửa Hang"
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault();
              play('click');
              setTab((prev) => (prev === 'forge' ? 'map' : 'forge'));
            }
          }}
        >
          <button
            type="button"
            role="tab"
            id="cave-tab-forge"
            aria-selected={tab === 'forge'}
            aria-controls="cave-panel-forge"
            className="tab cave-tab-btn"
            onClick={() => {
              play('click');
              setTab('forge');
            }}
          >
            <Hammer size={15} aria-hidden="true" />
            <span>Lò Rèn & Bình Máu</span>
          </button>
          <button
            type="button"
            role="tab"
            id="cave-tab-map"
            aria-selected={tab === 'map'}
            aria-controls="cave-panel-map"
            className="tab cave-tab-btn"
            onClick={() => {
              play('click');
              setTab('map');
            }}
          >
            <MapIcon size={15} aria-hidden="true" />
            <span>Bản Đồ 6 Vùng & Dịch Chuyển</span>
          </button>
        </div>

        <div className="cave-modal-wallets tabular">
          <span className="cave-wallet-chip is-coin" title="Số dư Xu hiện có">
            <CoinIcon size={15} />
            <strong>{state.account.coin.toLocaleString('vi-VN')}</strong>
          </span>
          <span className="cave-wallet-chip is-potion" title="Bình Huyết Ngọc trong túi">
            <FlaskConical size={14} aria-hidden="true" />
            <strong>
              {potions}/{CAVE_POTION.maxStack}
            </strong>
          </span>
        </div>
      </div>

      {/* TAB 1: BLACKSMITH FORGE, POTIONS & ORE TRADING */}
      {tab === 'forge' ? (
        <div
          role="tabpanel"
          id="cave-panel-forge"
          aria-labelledby="cave-tab-forge"
          className="cave-forge-panel"
        >
          {/* TOP PROMINENT MINERAL BUYBACK BAR (Zero scrolling needed to sell ores!) */}
          <div className={`cave-ore-top-bar ${totalOreValue > 0 ? 'has-ores' : ''}`}>
            <div className="cave-ore-top-head">
              <div className="cave-ore-top-title">
                <span className="cave-ore-top-icon" aria-hidden="true">
                  <CoinIcon size={17} />
                </span>
                <div>
                  <h3>Thu Mua Khoáng Sản · Thu Mua 5 Loại Quặng</h3>
                  <small>Bán trực tiếp toàn bộ quặng thành Xu ngay tại đây hoặc trong Balo</small>
                </div>
              </div>
              <span className="cave-ore-total-pill tabular">
                {totalOreValue > 0 ? `+${totalOreValue.toLocaleString('vi-VN')} Xu` : '0 Xu'}
              </span>
            </div>

            <div className="cave-ore-chips" aria-label="5 loại khoáng sản hiện có">
              {CAVE_RESOURCES.map((r) => {
                const qty = state.account.resources[r.id] ?? 0;
                const sub = qty * r.price;
                return (
                  <div
                    key={r.id}
                    className={`cave-ore-chip ${qty > 0 ? 'is-stocked' : ''}`}
                    title={`${r.name}: ×${qty} (${r.price} Xu / viên · Tổng ${sub.toLocaleString('vi-VN')} Xu)`}
                  >
                    <span
                      className="cave-ore-chip-gem"
                      style={{ backgroundColor: hexColor(r.color) }}
                      aria-hidden="true"
                    >
                      <Gem size={11} />
                    </span>
                    <div className="cave-ore-chip-text">
                      <strong>{r.name}</strong>
                      <small className="tabular">
                        ×{qty} · {sub.toLocaleString('vi-VN')} Xu
                      </small>
                    </div>
                  </div>
                );
              })}
            </div>

            <Button
              block
              variant="reward"
              loading={busy && pending.current?.action === 'sell'}
              disabled={busy || !connected || totalOreValue <= 0}
              onClick={() => runTrade('sell')}
            >
              {totalOreValue > 0
                ? `💰 Thu Mua Khoáng Sản — Bán tất cả 5 loại quặng (+${totalOreValue.toLocaleString('vi-VN')} Xu)`
                : 'Chưa có khoáng sản trong túi để bán'}
            </Button>

            {message ? (
              <p role="status" className={`cave-trade-message tone-${messageTone}`}>
                {message}
              </p>
            ) : null}
          </div>

          {/* Potions Restock Bar */}
          <div className="cave-potion-bar">
            <div className="cave-potion-info">
              <div className="cave-potion-badge" aria-hidden="true">
                <FlaskConical size={20} />
              </div>
              <div>
                <strong>
                  {CAVE_POTION.name}{' '}
                  <span className="cave-potion-stock tabular">
                    ({potions}/{CAVE_POTION.maxStack} bình)
                  </span>
                </strong>
                <small>
                  Hồi +{CAVE_POTION.healAmount} Máu ngay khi chiến đấu (phím H) · {CAVE_POTION.price} Xu /
                  bình
                </small>
              </div>
            </div>
            <div className="cave-potion-actions">
              <Button
                size="sm"
                variant="secondary"
                disabled={busy || !connected || potionSpace < 1 || state.account.coin < CAVE_POTION.price}
                onClick={() => runTrade('buy_potion', { quantity: 1 })}
              >
                +1 Bình ({CAVE_POTION.price} Xu)
              </Button>
              {bulkQty > 1 ? (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy || !connected || state.account.coin < CAVE_POTION.price * bulkQty}
                  onClick={() => runTrade('buy_potion', { quantity: bulkQty })}
                >
                  +{bulkQty} Bình ({CAVE_POTION.price * bulkQty} Xu)
                </Button>
              ) : null}
            </div>
          </div>

          {/* 6 Weapons Forge Grid */}
          <div className="cave-section-head">
            <h3>Lò Rèn 6 Thanh Kiếm</h3>
            <span>Trang bị ngay sau khi rèn · Đồng bộ ngoại hình nhân vật</span>
          </div>

          <div className="cave-weapons-grid">
            {CAVE_WEAPONS.map((w, index) => {
              const isEquipped = index === currentWeaponIdx;
              const isOwned = index < currentWeaponIdx;
              const canAfford = state.account.coin >= w.price;

              return (
                <div
                  key={w.id}
                  className={`cave-weapon-card ${isEquipped ? 'is-equipped' : isOwned ? 'is-owned' : ''}`}
                >
                  <div className="cave-weapon-card-top">
                    <div className="cave-weapon-art" style={{ borderColor: hexColor(w.color) }}>
                      <img
                        src={swordIcon(w.swordItemId)}
                        alt={w.name}
                        className="pixel"
                        width={42}
                        height={42}
                      />
                    </div>
                    <div className="cave-weapon-meta">
                      <div className="cave-weapon-name-row">
                        <strong>{w.name}</strong>
                        <span className={`cave-rarity-tag is-${w.rarity}`}>{RARITY_LABELS[w.rarity]}</span>
                      </div>
                      <div className="cave-weapon-numbers tabular">
                        <span>+{w.damage} Sát thương</span>
                        <span>·</span>
                        <span>{Math.round(w.critChance * 100)}% Chí mạng</span>
                      </div>
                    </div>
                  </div>

                  <p className="cave-weapon-desc">{w.passiveLabel}</p>

                  <Button
                    size="sm"
                    block
                    variant={
                      isEquipped ? 'secondary' : isOwned ? 'secondary' : canAfford ? 'primary' : 'secondary'
                    }
                    disabled={busy || !connected || isEquipped || (!isOwned && !canAfford)}
                    onClick={() => runTrade('buy', { item: w.id })}
                  >
                    {isEquipped
                      ? '✓ Đang trang bị'
                      : isOwned
                        ? 'Trang bị lại (Miễn phí)'
                        : `Rèn · ${w.price.toLocaleString('vi-VN')} Xu`}
                  </Button>
                </div>
              );
            })}
          </div>

          {!message ? (
            <p role="status" className="cave-trade-message tone-info">
              Kiếm Tập Sự và 2 Bình Huyết Ngọc đầu tiên được cấp sẵn cho mỗi chuyến thám hiểm.
            </p>
          ) : null}
        </div>
      ) : (
        /* TAB 2: 6 BIOMES MAP & FLOOR TELEPORT */
        <div role="tabpanel" id="cave-panel-map" aria-labelledby="cave-tab-map" className="cave-map-panel">
          <div className="cave-map-summary">
            <span>
              <Trophy size={15} aria-hidden="true" />
              Kỷ lục sâu nhất:{' '}
              <strong className="tabular">
                Tầng {highestFloor}/{CAVE_MAX_FLOOR}
              </strong>
            </span>
            <span>
              <Check size={15} aria-hidden="true" />
              Đã dọn hôm nay:{' '}
              <strong className="tabular">
                {clearedSet.size}/{CAVE_MAX_FLOOR} tầng
              </strong>
            </span>
          </div>

          <div className="cave-biome-grid">
            {CAVE_BIOMES.map((biome) => {
              const cpUnlocked = unlockedCheckpoints.includes(biome.checkpointFloor);
              const recWeapon = getCaveWeapon(biome.recommendedWeapon);
              const primaryRes = CAVE_RESOURCES.find((r) => r.id === biome.primaryResource);
              const floors = [biome.floorStart, biome.floorStart + 1, biome.floorEnd];
              const clearedInBiome = floors.filter((f) => clearedSet.has(f)).length;

              return (
                <article
                  key={biome.id}
                  className={`cave-biome-card ${cpUnlocked ? 'is-unlocked' : 'is-locked'}`}
                  style={{ '--biome-card-accent': biome.palette.accent } as CSSProperties}
                >
                  <div className="cave-biome-card-head">
                    <div>
                      <span
                        className="cave-biome-range tabular"
                        style={{
                          backgroundColor: biome.palette.badgeBg,
                          color: biome.palette.badgeText,
                        }}
                      >
                        Vùng {biome.index} · Tầng {biome.floorStart}–{biome.floorEnd}
                      </span>
                      <h4>{biome.name}</h4>
                    </div>
                    <span className="cave-biome-today tabular" title="Số tầng đã dọn hôm nay trong vùng này">
                      {clearedInBiome}/3 hôm nay
                    </span>
                  </div>

                  <p className="cave-biome-sub">{biome.subtitle}</p>

                  <div className="cave-biome-tags">
                    {biome.featuredEnemies.map((kind) => (
                      <span key={kind} className="cave-enemy-tag">
                        {ENEMY_KIND_LABELS[kind]}
                      </span>
                    ))}
                  </div>

                  {biome.bossFloor && biome.bossName ? (
                    <div className="cave-biome-boss">
                      <Crown size={13} aria-hidden="true" />
                      <span>
                        {biome.bossFloor === CAVE_MAX_FLOOR ? 'Boss Cuối' : 'Mini-Boss'} Tầng{' '}
                        {biome.bossFloor}: <strong>{biome.bossName}</strong>
                      </span>
                    </div>
                  ) : null}

                  <div className="cave-biome-meta">
                    <span>Khuyên dùng: {recWeapon.name}</span>
                    {primaryRes ? <span>Quặng chính: {primaryRes.name}</span> : null}
                  </div>

                  {/* Direct floor selectors inside biome */}
                  <div className="cave-floor-pills" role="group" aria-label={`Chọn tầng trong ${biome.name}`}>
                    {floors.map((f) => {
                      const canJump = state.floor === 0 && canSelectCaveFloor(f, highestFloor);
                      const isDone = clearedSet.has(f);
                      const isBossFloor = biome.bossFloor === f;
                      return (
                        <button
                          key={f}
                          type="button"
                          className={`cave-floor-btn tabular ${isDone ? 'is-done' : ''} ${isBossFloor ? 'is-boss' : ''}`}
                          disabled={!connected || !canJump}
                          title={
                            canJump
                              ? `Dịch chuyển thẳng vào Tầng ${f}${isDone ? ' (Đã dọn hôm nay)' : ''}`
                              : `Hoàn thành Tầng ${f - 1} để mở khóa Tầng ${f}`
                          }
                          onClick={() => teleportToFloor(f)}
                        >
                          {isDone ? (
                            <Check size={11} aria-hidden="true" />
                          ) : isBossFloor ? (
                            <Crown size={11} aria-hidden="true" />
                          ) : !canJump ? (
                            <Lock size={10} aria-hidden="true" />
                          ) : null}
                          <span>T{f}</span>
                        </button>
                      );
                    })}
                  </div>

                  <Button
                    size="sm"
                    block
                    variant={cpUnlocked ? 'primary' : 'secondary'}
                    disabled={!connected || !cpUnlocked || state.floor !== 0}
                    onClick={() => teleportToFloor(biome.checkpointFloor)}
                  >
                    {cpUnlocked ? (
                      <>
                        <DoorOpen size={14} aria-hidden="true" />
                        <span>Dịch chuyển mốc Tầng {biome.checkpointFloor}</span>
                      </>
                    ) : (
                      <>
                        <Lock size={13} aria-hidden="true" />
                        <span>Dọn Tầng {biome.checkpointFloor - 1} để mở khóa</span>
                      </>
                    )}
                  </Button>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </Modal>
  );
}

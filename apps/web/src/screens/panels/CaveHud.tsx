import {
  armInHand,
  artHaste,
  CAVE_BASE_MAX_HP,
  CAVE_CAMP_THEME,
  CAVE_COMBO,
  CAVE_DODGE,
  CAVE_POTION,
  CAVE_RESOURCES,
  MARTIAL_SKILLS,
  SKILL_FORMS,
  POISE,
  masteryPower,
  RAID,
  SOUL_TIME,
  SOULS,
  SURGE,
  swordStyle,
  weaponFamily,
  caveBiomeForFloor,
  getCaveWeapon,
  gemValue,
  temperPower,
  type CaveActionMessage,
  type CaveResource,
  type CaveSnapshot,
} from '@cozy/game-data';
import { useQueryClient } from '@tanstack/react-query';
import {
  CornerUpLeft,
  Crown,
  Feather,
  Flame,
  FlaskConical,
  Hammer,
  Hand,
  Heart,
  Keyboard,
  Map as MapIcon,
  Shield,
  Sparkles,
  Swords,
  Wind,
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
import { swordIcon } from '../../art/items';
import { CaveGate } from './CaveGate';
import { CaveShow, PuzzleCall, WrathCall, wrathNow } from './CaveShow';
import { TripDay } from './CaveCamp';
import { MateRow } from './CaveParty';
import { RaidCall, RaidCard } from './RaidHud';
import { GemRow, OfferModal, TripBag, TripSummary, TripTask } from './CaveTrip';
import { leavingCosts, openCamp, useCave, type CaveShopTab } from '../../game/cave-state';
import { net } from '../../game/net';
import { pressSoul } from '../../game/soul-press';
import { strikeButton, strikeNow } from '../../game/scenes';
import { newIdempotencyKey } from '../../lib/api';
import { triggerHaptic } from '../../lib/device';
import { qk } from '../../lib/queries';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { ConfirmDialog } from '../../ui/primitives';
import { SKILL_ICONS, soulFace } from './ArtsBoard';
import { DropCard } from './DropCard';
import { SkillKeybindModal } from './SkillKeybindModal';
import './cave.css';

const RESOURCE_SHORT_LABELS: Record<CaveResource, string> = {
  stone: 'Đá',
  iron: 'Sắt',
  crystal: 'Tinh thể',
  obsidian: 'Hắc diện',
  void_shard: 'Hư không',
};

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

/** How far the room's clock is ahead of this one. */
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
} & Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'onPointerDown'>) {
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

/** Who they are for now, how long it lasts, what they have saved up, and what they can still do to the whole hall. */
function SoulBar({
  own,
  saved,
}: {
  own: NonNullable<NonNullable<CaveSnapshot['combat']>['soul']>;
  saved: number;
}) {
  const left = useLiveRemainingMs(own.until);
  const { name, gauge, grand } = SOULS[own.id];
  const ripe = saved >= gauge.most;
  return (
    <div className={`cave-soul-bar ${left < 6000 ? 'is-ending' : ''}`}>
      <img src={soulFace(own.id)} alt="" />
      <div>
        <span>
          <strong>{name}</strong>
          <b className="tabular">{Math.ceil(left / 1000)} giây</b>
        </span>
        <i aria-hidden="true">
          <u style={{ transform: `scaleX(${Math.min(1, left / SOUL_TIME.lasts)})` }} />
        </i>
        <small className={own.grand ? 'is-spent' : ''}>
          <kbd>V</kbd> {grand.name}
          {own.grand ? ' (đã dùng)' : ''}
        </small>
      </div>
      <p className={ripe ? 'is-ripe' : ''}>
        <b className="tabular">
          {saved}
          {gauge.most === 100 ? '%' : ''}
        </b>
        <span>{gauge.name}</span>
        <span>
          <kbd>K</kbd> {own.id === 'seraph' ? 'gọi về' : 'tung ra'}
        </span>
      </p>
    </div>
  );
}

export function CaveHud() {
  const qc = useQueryClient();
  const state = useCave((s) => s.snapshot);
  const prompt = useCave((s) => s.prompt);
  const nearInteractable = useCave((s) => s.nearInteractable);
  const confirmAction = useCave((s) => s.confirmAction);
  const pendingNav = useCave((s) => s.pendingNav);
  const setConfirmAction = useCave((s) => s.setConfirmAction);
  const clearPendingNav = useCave((s) => s.clearPendingNav);
  const panel = useUi((s) => s.panel);
  const skillKeybinds = useUi((s) => s.skillKeybinds);
  const connected = useUi((s) => s.connection === 'online');
  const reducedMotion = useUi((s) => s.reducedMotion);
  const [keybindOpen, setKeybindOpen] = useState(false);
  const dismissedOffer = useCave((s) => s.dismissedOffer);
  const showing = useCave((s) => s.show?.kind === 'enter');
  const arriving = useCave((s) => s.show?.kind === 'soul' || s.show?.kind === 'grand');
  const summary = useCave((s) => s.summary);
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

  const offer = state?.trip?.offer ?? null;
  const showOffer = Boolean(offer) && dismissedOffer !== offer?.id && !panel;
  useEffect(() => {
    useCave.getState().setOfferOpen(showOffer);
    return () => useCave.getState().setOfferOpen(false);
  }, [showOffer]);

  // One short sound when there is enough energy to pour it all into the weapon.
  const poured = state?.trip ? (state.combat?.energy ?? 0) >= state.trip.burstCost : false;
  useEffect(() => {
    if (poured) play('pop');
  }, [poured]);

  const closeSummary = useCallback(() => useCave.getState().setSummary(null), []);

  const visitCamp = (tab: CaveShopTab) => {
    play('click');
    openCamp(tab);
  };

  const keepCanvasFocus = useCallback((e: React.MouseEvent) => {
    // Prevent HUD clicks from stealing keyboard focus so Space always attacks instead of re-clicking buttons.
    e.preventDefault();
  }, []);

  if (!state) return null;

  const isCamp = state.floor === 0;
  const biome = state.biome ?? caveBiomeForFloor(state.floor);
  const { trip, raid } = state;
  const basicComboStep = !isCamp && state.comboStep ? state.comboStep : null;
  const weapon = getCaveWeapon(state.account.weapon);
  const own = state.combat?.soul;
  const changed = own && own.until > (state.combat?.now ?? 0) ? SOULS[own.id] : null;
  const held = changed?.weapon ?? weapon.swordItemId;
  const secret = swordStyle(held)?.secret;
  const bow = weaponFamily(held) === 'bow';
  const maxHp = Math.max(1, state.maxHp || CAVE_BASE_MAX_HP);
  const hpRatio = Math.max(0, Math.min(1, state.hp / maxHp));
  const isLowHp = state.hp > 0 && hpRatio < 0.3;
  const isMidHp = !isLowHp && hpRatio < 0.58;

  const energy = Math.max(0, Math.min(100, state.combat?.energy ?? 100));
  const energyRatio = energy / 100;
  const snapshotNow = state.combat?.now ?? caveEffectiveNow();
  const guardUntil = state.combat && state.combat.guardUntil > snapshotNow ? state.combat.guardUntil : 0;

  const potions = state.account.potions ?? 0;
  const highestFloor = state.account.highestFloor ?? 0;

  const dodgeCooldownUntil =
    (state.dodgeCooldownUntil ?? 0) > snapshotNow ? (state.dodgeCooldownUntil ?? 0) : 0;
  const dodgeInvulnUntil = (state.dodgeInvulnUntil ?? 0) > snapshotNow ? (state.dodgeInvulnUntil ?? 0) : 0;
  const potionCooldownUntil =
    (state.potionCooldownUntil ?? 0) > snapshotNow ? (state.potionCooldownUntil ?? 0) : 0;
  const wind = trip ? gemValue(trip.gems, 'wind') / 100 : 0;
  const burst = trip?.burstCost ?? 100;
  const temper = state.account.temper?.[state.account.weapon] ?? 0;
  const wrath = trip ? wrathNow(trip, snapshotNow) : null;
  const surging = Boolean(trip?.surging);
  const isDead = state.hp <= 0;

  const combo = state.combo ?? { count: 0, multiplier: 1, label: '', expiresAt: 0 };

  const activeBoss = state.boss && state.boss.hp > 0 ? state.boss : null;
  const hudStyle = {
    '--cave-accent': isCamp ? CAVE_CAMP_THEME.accent : biome.palette.accent,
    '--cave-badge-bg': isCamp ? '#4b3617' : biome.palette.badgeBg,
    '--cave-badge-text': isCamp ? '#fde68a' : biome.palette.badgeText,
  } as CSSProperties;

  /** What the L key does can be done now. */
  const ready = changed ? !own!.spent || poured : poured;
  /** Feathers out in the foes, or what is in the gauge. */
  const saved = Object.values(own?.plumes ?? {}).reduce((sum, n) => sum + n, 0) + (own?.charge ?? 0);
  const ripe = Boolean(changed && saved >= changed.gauge.most);
  const eIsSkill = !isCamp && skillKeybinds.includes('E');
  const fIsSkill = !isCamp && skillKeybinds.includes('F');
  const interactKey = eIsSkill ? 'G' : 'E';
  const skillSet = state.combat?.set ?? [];
  const interact = () => {
    if (nearInteractable?.kind === 'exit' && !raid && (isCamp || state.cleared))
      setConfirmAction(isCamp ? 'exit_town' : 'retreat');
    else sendCaveAction({ action: 'interact' });
  };

  return (
    <div
      className={`cave-hud ${reducedMotion ? 'is-reduced-motion' : ''} ${showing ? 'is-showing' : ''} ${wrath ? 'has-wrath' : ''}`}
      style={hudStyle}
    >
      {/* TOP-LEFT: EXPEDITION STATUS CARD */}
      <section className="cave-status" aria-label="Trạng thái thám hiểm Hang Ngọc">
        <div className="cave-status-head">
          <span className="cave-biome-badge">
            <span>{isCamp ? 'Trạm Cửa Hang' : raid ? 'Điện Thủ Hộ' : biome.name}</span>
          </span>
          <span className="cave-floor-pill tabular">
            {isCamp ? `Sâu nhất: tầng ${highestFloor}` : raid ? biome.name : `TẦNG ${state.floor}`}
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
              {trip?.shield ? ` +${trip.shield}` : ''}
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
              {burst < 100 ? (
                <span className="cave-boss-notch" style={{ left: `${burst}%` }} aria-hidden="true" />
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Equipped Weapon */}
        <div
          className="cave-weapon-strip"
          title={`+${weapon.damage} sát thương · ${weapon.passiveLabel} · ${Math.round(weapon.critChance * 100)}% chí mạng`}
        >
          <div className="cave-weapon-thumb" style={{ borderColor: hexColor((changed ?? weapon).color) }}>
            <img
              src={changed ? soulFace(changed.id) : swordIcon(weapon.swordItemId)}
              alt=""
              className={changed ? undefined : 'pixel'}
              width={22}
              height={22}
            />
          </div>
          <strong className="cave-weapon-name">
            {changed ? changed.name : `${weapon.name}${temper ? ` +${temper}` : ''}`}
          </strong>
          <span className="cave-weapon-stats tabular">
            {Math.round(
              raid?.damage ??
                trip?.week?.damage ??
                Math.max(weapon.damage * temperPower(temper), changed?.least ?? 0),
            )}
          </span>
        </div>

        <MateRow state={state} />
        {trip && !raid ? <TripDay trip={trip} /> : null}
        {trip ? <GemRow trip={trip} weapon={armInHand(state.account.weapon, state.account.arts)} /> : null}

        {/* What has been dug up so far; nothing dug up, nothing shown. */}
        {isCamp && CAVE_RESOURCES.some((r) => state.account.resources[r.id]) ? (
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
              raid
                ? 'Về Trạm Cửa Hang, không mất gì'
                : isCamp
                  ? 'Rời Trạm Cửa Hang quay về Thị Trấn (có hộp thoại xác nhận)'
                  : 'Bỏ dở chuyến đi và về Trạm Cửa Hang (có hộp thoại xác nhận)'
            }
            onClick={() => {
              play('click');
              setConfirmAction(isCamp ? 'exit_town' : 'retreat');
            }}
          >
            <CornerUpLeft size={12} aria-hidden="true" />
            <span>{isCamp ? 'Về Thị Trấn' : 'Rút về Trạm'}</span>
          </button>
        </div>
      </section>

      {/* TOP-CENTER: BOSS HEALTH BAR */}
      {activeBoss ? (
        <BossHealthBar
          boss={activeBoss}
          floor={state.floor}
          warded={Boolean(raid?.ward)}
          world={Boolean(raid)}
        />
      ) : null}
      {raid && !panel ? (
        <RaidCall state={state} raid={raid} sid={net.sessionId} clockOffset={caveServerClockOffsetMs} />
      ) : null}

      <CaveShow />
      <DropCard />
      {trip?.puzzle && !trip.puzzle.solved ? <PuzzleCall puzzle={trip.puzzle} /> : null}
      {wrath ? <WrathCall wrath={wrath} clockOffset={caveServerClockOffsetMs} /> : null}

      {/* TOP-RIGHT: FLOOR PROGRESS & COMBO COUNTER */}
      <aside className="cave-top-right" aria-label="Tiến độ tầng và chuỗi liên kích">
        <div className="cave-progress-card">
          {isCamp ? (
            <>
              <div className="cave-progress-lines">
                <div className="cave-progress-line">
                  <span>Bình Huyết Ngọc</span>
                  <strong className="tabular">
                    {potions}/{CAVE_POTION.maxStack}
                  </strong>
                </div>
                <button
                  type="button"
                  className="cave-camp-skills-toggle"
                  onMouseDown={keepCanvasFocus}
                  onClick={() => visitCamp('arts')}
                >
                  <span className="cave-camp-skills-label">
                    <Swords size={12} aria-hidden="true" />
                    <span>Võ công</span>
                  </span>
                  <span className="cave-camp-skills-icons" aria-hidden="true">
                    {skillSet.map((id) => {
                      const Icon = SKILL_ICONS[id];
                      return <Icon key={id} size={14} />;
                    })}
                  </span>
                </button>
              </div>
            </>
          ) : trip ? (
            <>
              {raid ? (
                <RaidCard raid={raid} clockOffset={caveServerClockOffsetMs} />
              ) : (
                <>
                  <TripTask trip={trip} clockOffset={caveServerClockOffsetMs} />
                  <TripBag trip={trip} />
                </>
              )}
              {offer && dismissedOffer === offer.id ? (
                <button
                  type="button"
                  className="cave-reopen-offer"
                  onClick={() => {
                    play('pop');
                    useCave.getState().setDismissedOffer(null);
                  }}
                >
                  <Sparkles size={13} aria-hidden="true" />
                  <span>{offer.title}</span>
                </button>
              ) : null}
            </>
          ) : null}
        </div>

        {/* COMBO COUNTER (isolated timer leaf) */}
        {combo.count > 0 ? (
          <CaveComboCard count={combo.count} multiplier={combo.multiplier} expiresAt={combo.expiresAt} />
        ) : null}
      </aside>

      {/* BOTTOM-CENTER: CONTEXT PROMPT + ACTION DOCK */}
      {!panel ? (
        <div className="cave-dock-wrap">
          {changed && !arriving ? <SoulBar own={own!} saved={saved} /> : null}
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
                  onClick={() => visitCamp('forge')}
                >
                  <Hammer size={17} aria-hidden="true" /> Lò Rèn
                </button>
                <button
                  type="button"
                  className="cave-act-btn"
                  disabled={!connected}
                  onClick={() => visitCamp('map')}
                >
                  <MapIcon size={17} aria-hidden="true" /> Xuống Hang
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
                    name={bow ? 'Bắn, giữ để kéo căng' : 'Đánh'}
                    label={`${bow ? 'Bắn, giữ để kéo căng' : 'Đánh thường'} (${fIsSkill ? 'Space' : 'Space hoặc F'})`}
                    icon={Swords}
                    className="cave-slot cave-slot-attack"
                    dots={basicComboStep}
                    disabled={!connected || isDead || Boolean(state.combat?.casting)}
                    onPointerDown={(e) => {
                      if (e.pointerType === 'touch') triggerHaptic(14);
                      strikeButton.onPointerDown(e);
                    }}
                    onClick={strikeButton.onClick}
                  />
                  <CaveKey
                    hint="K"
                    name={
                      changed?.heavy ??
                      (secret
                        ? 'Đòn mạnh'
                        : `Đòn mạnh. Đầy nội lực thì mạnh thêm ${Math.round(SURGE.more * masteryPower(state.account.arts?.mastery[state.account.weapon] ?? 0) * 100)}%, không tốn gì`)
                    }
                    label={`${changed?.heavy ?? 'Đòn mạnh'} (K)`}
                    icon={Hammer}
                    className={`cave-slot ${ripe ? 'cave-slot-ripe' : ''} ${surging ? 'cave-slot-brims' : ''}`}
                    badge={changed && saved ? String(saved) : undefined}
                    disabled={!connected || isDead || Boolean(state.combat?.casting)}
                    onClick={() => strikeNow('heavy')}
                  />
                  {changed || secret ? (
                    <CaveKey
                      hint="L"
                      name={
                        changed
                          ? `${changed.ultimate.name}, ${!own!.spent ? 'lần này miễn phí' : `dốc ${burst} nội lực`}`
                          : `Bí kíp ${secret!.name}, dốc ${burst} nội lực`
                      }
                      label={`${changed ? changed.ultimate.name : `Bí kíp ${secret!.name}`} (L)`}
                      icon={Flame}
                      className={`cave-slot cave-slot-secret ${ready ? 'is-highlight' : ''}`}
                      badge={ready ? undefined : `${Math.floor((energy / burst) * 100)}%`}
                      disabled={!connected || isDead || !ready || Boolean(state.combat?.casting)}
                      onClick={() => strikeNow('secret')}
                    />
                  ) : null}
                  {own ? (
                    <CaveKey
                      hint="V"
                      name={
                        changed
                          ? `${changed.grand.name}: cả phòng, ${own.grand ? 'đã dùng' : 'một lần'}`
                          : `Hóa thân ${SOULS[own.id].name} trong ${SOUL_TIME.lasts / 1000} giây, dốc ${burst} nội lực`
                      }
                      label={`${changed ? changed.grand.name : `Hóa thân ${SOULS[own.id].name}`} (V)`}
                      icon={own.id === 'seraph' ? Feather : Sparkles}
                      className={`cave-slot cave-slot-soul ${(changed ? !own.grand : poured) ? 'is-highlight' : ''}`}
                      until={!changed && own.readyAt > snapshotNow ? own.readyAt : 0}
                      span={SOUL_TIME.rests}
                      badge={
                        changed || poured || own.readyAt > snapshotNow
                          ? undefined
                          : `${Math.floor((energy / burst) * 100)}%`
                      }
                      disabled={
                        !connected ||
                        isDead ||
                        !(changed ? !own.grand : poured) ||
                        Boolean(state.combat?.casting)
                      }
                      onClick={() => pressSoul(state)}
                    />
                  ) : null}
                  <CaveKey
                    hint="Shift"
                    name="Lướt né"
                    label="Lướt né (Shift)"
                    icon={Wind}
                    className={`cave-slot cave-slot-dodge ${dodgeInvulnUntil ? 'is-active' : ''}`}
                    until={dodgeCooldownUntil}
                    span={CAVE_DODGE.cooldownMs * (1 - wind)}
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
                {state.combat && skillSet.length ? (
                  <div className="cave-skillbar" role="group" aria-label="Chiêu thức Võ Đường">
                    {skillSet.map((id, slot) => {
                      const combat = state.combat!;
                      const skill = MARTIAL_SKILLS.find((one) => one.id === id)!;
                      const side = combat.form[id];
                      const name = side ? `${skill.name} · ${SKILL_FORMS[id][side].name}` : skill.name;
                      const until = combat.cooldowns[id] ?? 0;
                      return (
                        <CaveKey
                          key={id}
                          hint={skillKeybinds[slot]!}
                          name={name}
                          label={`Phím ${skillKeybinds[slot]} · ${name}, tốn ${skill.energy} nội lực`}
                          icon={SKILL_ICONS[id]}
                          className={`cave-skill ${combat.casting === id ? 'is-casting' : ''}`}
                          color={hexColor(skill.color)}
                          until={until > snapshotNow ? until : 0}
                          span={skill.cooldown * combat.haste * artHaste(state.account.arts?.known[id] ?? 1)}
                          badge={energy < skill.energy ? String(skill.energy) : undefined}
                          disabled={!connected || isDead || energy < skill.energy}
                          onClick={() => sendCaveAction({ action: 'cast', skill: id })}
                        />
                      );
                    })}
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
            (confirmAction === 'exit_town' ? 'Rời Hang Ngọc về Thị trấn?' : 'Rút về Trạm Cửa Hang?')
          }
          body={pendingNav?.body ?? leavingCosts(state)}
          confirmLabel={
            pendingNav?.confirmLabel ?? (confirmAction === 'exit_town' ? 'Về Thị trấn' : 'Rút về Cửa Hang')
          }
          danger={!raid && (confirmAction === 'retreat' || Boolean(pendingNav) || state.floor > 0)}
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

      {panel === 'cave-gate' && isCamp ? <CaveGate state={state} connected={connected} /> : null}
      {showOffer ? <OfferModal state={state} connected={connected} /> : null}
      {summary && !panel ? <TripSummary summary={summary} onClose={closeSummary} /> : null}

      <SkillKeybindModal open={keybindOpen} set={skillSet} onClose={() => setKeybindOpen(false)} />
    </div>
  );
}

function BossHealthBar({
  boss,
  floor,
  warded,
  world,
}: {
  boss: NonNullable<ReturnType<typeof useCave.getState>['snapshot']>['boss'];
  floor: number;
  /** Behind its ward hardly anything gets to it. */
  warded: boolean;
  /** It is the one that all of them fight together. */
  world: boolean;
}) {
  if (!boss) return null;
  const maxHp = Math.max(1, boss.maxHp);
  const ratio = Math.max(0, Math.min(1, boss.hp / maxHp));
  const pct = Math.ceil(ratio * 100);
  const isFinalBoss = floor === 18;
  const isEnraged = boss.enraged || boss.phase >= 2;
  const phaseMarks = world
    ? RAID.wardAt.map((share) => share * 100)
    : boss.maxPhases === 3
      ? [35, 65]
      : boss.maxPhases === 2
        ? [50]
        : [];

  return (
    <section
      className={`cave-boss-bar ${isFinalBoss ? 'is-final-boss' : ''} ${isEnraged ? 'is-enraged' : ''} ${warded ? 'is-warded' : ''}`}
      aria-label={`Thanh máu Boss ${boss.name}`}
    >
      <div className="cave-boss-head">
        <div className="cave-boss-identity">
          <span className="cave-boss-crest" aria-hidden="true">
            {isFinalBoss ? <Crown size={15} /> : <Flame size={15} />}
          </span>
          <div className="cave-boss-titles">
            <strong>{boss.name}</strong>
            <span>{world ? 'Trùm thế giới' : boss.title}</span>
          </div>
        </div>
        {boss.maxPhases > 1 ? (
          <span className={`cave-boss-phase ${isEnraged ? 'is-furious' : ''}`}>
            Giai đoạn {boss.phase}/{boss.maxPhases}
          </span>
        ) : null}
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

      {boss.poise === undefined ? null : (
        <div
          className={`cave-boss-poise ${boss.weak ? 'is-weak' : ''}`}
          role="progressbar"
          aria-label="Thế đứng của trùm"
          aria-valuenow={Math.max(0, boss.poise)}
          aria-valuemin={0}
          aria-valuemax={POISE.full}
        >
          <i style={{ transform: `scaleX(${boss.weak ? 1 : Math.max(0, boss.poise) / POISE.full})` }} />
        </div>
      )}

      {boss.skillLabel ? (
        <div className="cave-boss-skill-callout" role="status" aria-live="polite">
          <span>⚠ {boss.skillLabel.toLocaleUpperCase('vi-VN')}!</span>
        </div>
      ) : null}

      <div className="cave-boss-foot tabular">
        <span>
          {Math.max(0, Math.round(boss.hp)).toLocaleString('vi-VN')} / {maxHp.toLocaleString('vi-VN')} HP
        </span>
        <strong>{warded ? 'CÓ KẾT GIỚI' : boss.weak ? 'ĐANG YẾU, ĐÁNH!' : `${pct}%`}</strong>
      </div>
    </section>
  );
}

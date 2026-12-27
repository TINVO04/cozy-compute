import {
  armInHand,
  bagEmpty,
  BAG_LOSS,
  CAVE_REGIONS,
  CAVE_RESOURCES,
  elementCount,
  gemDef,
  GEM_ELEMENTS,
  gemText,
  GEM_SLOTS,
  GEMS_TO_RESONATE,
  guardianName,
  REACTIONS,
  reactions,
  resonances,
  ROOM_KINDS,
  splitBag,
  TRIP_ROOMS,
  type CaveActionMessage,
  type CaveSnapshot,
  type CaveSummary,
  type CaveTripView,
  type ArmInHand,
  type CaveGem,
  clockText,
} from '@cozy/game-data';
import { Check, Crown, Gem, Sparkles, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useCave } from '../../game/cave-state';
import { net } from '../../game/net';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { useFocusKept } from '../../ui/focus';
import { WeekClock } from './CaveWeek';
import { BagLine, GemMark } from './CaveBag';
import { LiftChoice } from './CaveLift';

const send = (msg: CaveActionMessage) => net.send('cave:action', msg);
/** The gems in the weapon, five places, with what is in tune. */
export function GemRow({ trip, weapon }: { trip: CaveTripView; weapon: ArmInHand }) {
  return (
    <div className="cave-gem-row" role="list" aria-label="Ngọc đang khảm">
      {Array.from({ length: GEM_SLOTS }, (_, i) => {
        const gem = trip.gems[i];
        if (!gem)
          return <span key={i} role="listitem" className="cave-gem is-empty" aria-label="Ô ngọc trống" />;
        const words = `${gemDef(gem.id).name} bậc ${gem.level}: ${gemText(gem)}`;
        return (
          <span key={gem.id} role="listitem" title={words} aria-label={words}>
            <GemMark gem={gem} />
          </span>
        );
      })}
      {trip.resonant.map((e) => (
        <em
          key={e}
          className="cave-tuned"
          style={{ '--gem': GEM_ELEMENTS[e].color } as CSSProperties}
          title={GEM_ELEMENTS[e].resonance}
        >
          {GEM_ELEMENTS[e].name}
        </em>
      ))}
      {reactions(trip.gems, weapon).map((id) => {
        const { name, text } = REACTIONS.find((r) => r.id === id)!;
        return (
          <em key={id} className="cave-reaction" title={text}>
            {name}
          </em>
        );
      })}
    </div>
  );
}

/** What has been found on the way, and what a fall would cost. */
export function TripBag({ trip }: { trip: CaveTripView }) {
  if (bagEmpty(trip.bag)) return null;
  const { lost } = splitBag(trip.bag, 'fall');
  const pieces = CAVE_RESOURCES.reduce((n, r) => n + lost.resources[r.id], lost.essence);
  return (
    <div className="cave-trip-bag">
      <BagLine bag={trip.bag} label="Túi của chuyến này" />
      {pieces ? <small>Gục thì mất {pieces} món trong túi</small> : null}
    </div>
  );
}

function useSecondsLeft(until: number | undefined, offset: number): number {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!until) return;
    const tell = () => setLeft(Math.max(0, Math.ceil((until - Date.now() - offset) / 1000)));
    tell();
    const timer = window.setInterval(tell, 250);
    return () => window.clearInterval(timer);
  }, [until, offset]);
  return left;
}

/** The room's task and how far along the way it is. */
export function TripTask({ trip, clockOffset }: { trip: CaveTripView; clockOffset: number }) {
  const left = useSecondsLeft(trip.task.until, clockOffset);
  const voting = useSecondsLeft(trip.voteUntil, clockOffset);
  const { task } = trip;
  return (
    <>
      {trip.week ? <WeekClock week={trip.week} clockOffset={clockOffset} /> : null}
      <div className="cave-progress-head">
        {task.done ? (
          <Check size={14} className="cave-ok-icon" aria-hidden="true" />
        ) : trip.kind === 'boss' ? (
          <Crown size={14} className="cave-gold-icon" aria-hidden="true" />
        ) : (
          <Sparkles size={14} className="cave-enemy-icon" aria-hidden="true" />
        )}
        <strong className={task.done ? 'is-cleared' : ''} role="status">
          {task.text}
        </strong>
        {task.of ? (
          <b className="tabular">
            {task.now}/{task.of}
          </b>
        ) : task.until && !task.done ? (
          <b className="tabular">{left} giây</b>
        ) : null}
      </div>
      <ol className="cave-trail" aria-label={`Phòng ${trip.room + 1} trên ${TRIP_ROOMS}`}>
        {Array.from({ length: TRIP_ROOMS }, (_, i) => (
          <li
            key={i}
            className={
              i < trip.room ? 'is-past' : i === trip.room ? 'is-here' : i === TRIP_ROOMS - 1 ? 'is-end' : ''
            }
          />
        ))}
      </ol>
      {trip.votes ? (
        <small className="cave-voting" role="status">
          {trip.doors[0]?.id === 'lift' ? 'Chờ cả đội chọn đường' : 'Chờ cả đội chọn cửa'} · {voting} giây
        </small>
      ) : null}
      {trip.core ? (
        <div className="cave-poi-row is-ready-biome">
          <Gem size={12} aria-hidden="true" />
          <span>Khối ngọc {Math.ceil((trip.core.hp / trip.core.maxHp) * 100)}%</span>
        </div>
      ) : null}
      {trip.carry ? (
        <small className="cave-carry">Thưởng mang túi: +{trip.carry * 100}% Tinh Túy</small>
      ) : null}
    </>
  );
}

/** What putting one gem in the place of another opens and closes, said before it is done. */
function SwapWords({
  gems,
  option,
  weapon,
}: {
  gems: readonly CaveGem[];
  /** `out:<the one that goes>:<the new one>/<its level>` */
  option: string;
  weapon: ArmInHand;
}) {
  const [word, gone, coming] = option.split(':');
  if (word !== 'out' || !coming) return null;
  const [id, level] = coming.split('/') as [CaveGem['id'], string];
  const after = gems.map((g) => (g.id === gone ? { id, level: Number(level) as CaveGem['level'] } : g));
  const told = (of: readonly CaveGem[]) => [
    ...resonances(of, weapon).map((e) => `cộng hưởng ${GEM_ELEMENTS[e].name}`),
    ...reactions(of, weapon).map((r) => REACTIONS.find((x) => x.id === r)!.name),
  ];
  const [had, has] = [told(gems), told(after)];
  const lost = had.filter((x) => !has.includes(x));
  const won = has.filter((x) => !had.includes(x));
  return (
    <>
      {lost.length ? <em className="is-lost">Mất {lost.join(', ')}</em> : null}
      {won.length ? <em>Mở {won.join(', ')}</em> : null}
      {lost.length || won.length ? null : <em>Không đổi cộng hưởng nào</em>}
    </>
  );
}

/** Whatever may be chosen now: gems, the spring, the trader, the lift. */
export function OfferModal({ state, connected }: { state: CaveSnapshot; connected: boolean }) {
  const trip = state.trip!;
  const offer = trip.offer!;
  const box = useRef<HTMLDivElement>(null);
  useFocusKept(box);
  const still = useUi((s) => s.reducedMotion);
  const [picked, setPicked] = useState<string | null>(null);
  const dismiss = useCallback(() => useCave.getState().setDismissedOffer(offer.id), [offer.id]);
  const pick = useCallback(
    (id: string) => {
      const option = offer.options.find((o) => o.id === id);
      if (!connected || picked || !option || option.barred) return;
      setPicked(id);
      play('cave_loot');
      send({ action: 'pick', offer: offer.id, option: id });
    },
    [connected, offer, picked],
  );
  useEffect(() => {
    setPicked(null);
    box.current?.querySelector<HTMLButtonElement>('.cave-offer-card:not(:disabled)')?.focus();
  }, [offer.id]);
  // The number keys choose here, instead of throwing a martial skill.
  useEffect(() => {
    useUi.getState().incModalCount();
    const onKey = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement | null;
      if (at && (at.matches('input, textarea, select') || at.isContentEditable)) return;
      if (e.key === 'Escape') dismiss();
      else {
        const option = offer.options[Number(e.key) - 1];
        if (!option) return;
        pick(option.id);
      }
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      useUi.getState().decModalCount();
      window.removeEventListener('keydown', onKey, true);
    };
  }, [dismiss, offer, pick]);

  const weapon = armInHand(state.account.weapon, state.account.arts);
  return createPortal(
    <div
      className={`cave-offer-backdrop backdrop ${still ? 'is-reduced-motion' : ''}`}
      onMouseDown={(e) => e.target === e.currentTarget && dismiss()}
    >
      <div
        ref={box}
        className={`cave-offer-modal is-${offer.kind}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cave-offer-title"
        tabIndex={-1}
      >
        <div className="cave-offer-header">
          <h2 id="cave-offer-title">
            {offer.kind === 'lift' && !trip.week ? `Đã hạ ${guardianName(trip.region)}!` : offer.title}
          </h2>
          <p>{offer.kind === 'lift' && !trip.week ? 'Về trại, hay xuống sâu thêm một vùng?' : offer.text}</p>
          <button type="button" className="cave-offer-close" aria-label="Để sau (Esc)" onClick={dismiss}>
            <X size={18} />
          </button>
        </div>
        {offer.kind === 'lift' ? (
          <LiftChoice
            trip={trip}
            options={offer.options}
            picked={picked}
            disabled={!connected || Boolean(picked)}
            onPick={pick}
          />
        ) : (
          <div
            className={`cave-offer-grid ${offer.options.length > 4 ? 'is-many' : offer.options.length === 2 ? 'is-pair' : ''}`}
          >
            {offer.options.map((option, i) => {
              const element = option.gem ? gemDef(option.gem.id).element : null;
              const count = element ? elementCount(trip.gems, weapon, element) : 0;
              const adds = offer.kind === 'gem' && element && !trip.gems.some((g) => g.id === option.gem!.id);
              const missing = GEMS_TO_RESONATE - count - (adds ? 1 : 0);
              const had = reactions(trip.gems, weapon);
              const opens =
                adds && trip.gems.length < GEM_SLOTS
                  ? reactions([...trip.gems, option.gem!], weapon).filter((id) => !had.includes(id))
                  : [];
              return (
                <button
                  key={option.id}
                  type="button"
                  className={`cave-offer-card ${picked === option.id ? 'is-picked' : ''}`}
                  style={
                    { '--offer-color': element ? GEM_ELEMENTS[element].color : '#c9a227' } as CSSProperties
                  }
                  disabled={!connected || Boolean(picked) || Boolean(option.barred)}
                  onClick={() => pick(option.id)}
                >
                  <span className="cave-offer-card-top">
                    <kbd>{i + 1}</kbd>
                    {option.gem ? <GemMark gem={option.gem} size={20} /> : null}
                  </span>
                  <strong>{option.title}</strong>
                  <span>{option.text}</span>
                  {option.barred ? <em>{option.barred}</em> : null}
                  {adds ? (
                    <em>
                      {missing > 0
                        ? `Thêm viên này còn thiếu ${missing} để cộng hưởng ${GEM_ELEMENTS[element].name}`
                        : count >= GEMS_TO_RESONATE
                          ? `Hệ ${GEM_ELEMENTS[element].name} đang cộng hưởng`
                          : `Cộng hưởng: ${GEM_ELEMENTS[element].resonance}`}
                    </em>
                  ) : null}
                  {offer.kind === 'swap' ? (
                    <SwapWords gems={trip.gems} option={option.id} weapon={weapon} />
                  ) : null}
                  {opens.map((id) => {
                    const { name, text } = REACTIONS.find((r) => r.id === id)!;
                    return (
                      <em key={id}>
                        Mở {name}: {text}
                      </em>
                    );
                  })}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

const ENDS: Record<CaveSummary['end'], string> = {
  home: 'Về Tới Nơi An Toàn',
  leave: 'Rút Lui Giữa Chừng',
  fall: 'Gục Trong Hang',
};

/** What came of an expedition. */
export function TripSummary({ summary, onClose }: { summary: CaveSummary; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useFocusKept(box);
  const still = useUi((s) => s.reducedMotion);
  useEffect(() => {
    useUi.getState().incModalCount();
    button.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      useUi.getState().decModalCount();
      window.removeEventListener('keydown', onKey, true);
    };
  }, [onClose]);
  const share = BAG_LOSS[summary.end] * 100;
  const place = useCave((s) => s.snapshot?.account.weekly?.mine);
  return createPortal(
    <div
      className={`cave-offer-backdrop backdrop ${still ? 'is-reduced-motion' : ''}`}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={box}
        className="cave-offer-modal is-summary"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cave-summary-title"
      >
        <div className="cave-offer-header">
          <h2 id="cave-summary-title">{summary.gaveUp ? 'Bỏ Dở Giữa Trận' : ENDS[summary.end]}</h2>
          <p>
            {CAVE_REGIONS[summary.region - 1]!.biome.name}
            {summary.depth ? ` · Vực ${summary.depth}` : ''} · đã qua {summary.rooms} phòng
            {summary.best ? ` · đòn mạnh nhất ${summary.best.toLocaleString('vi-VN')}` : ''}
          </p>
        </div>
        {summary.week ? (
          <section>
            <h3>Thử thách tuần</h3>
            {summary.week.ms ? (
              <p className="cave-week-time">
                <strong className="tabular">{clockText(summary.week.ms)}</strong>
                {place ? ` Đang đứng hạng ${place.place}, giờ tốt nhất ${clockText(place.ms)}.` : ''}
              </p>
            ) : (
              <p>Chưa hạ được kẻ canh thang máy nên lần này không tính giờ. Thử lại lúc nào cũng được.</p>
            )}
          </section>
        ) : (
          <section>
            <h3>Mang về</h3>
            {bagEmpty(summary.kept) ? <p>Túi trống.</p> : <BagLine bag={summary.kept} label="Đồ mang về" />}
          </section>
        )}
        {bagEmpty(summary.lost) ? null : (
          <section className="is-lost">
            <h3>Rơi mất ({share}% từng loại, làm tròn xuống)</h3>
            <BagLine bag={summary.lost} label="Đồ bị mất" />
          </section>
        )}
        {summary.gems.length ? (
          <section>
            <h3>Ngọc đã ghép</h3>
            <div className="cave-gem-row">
              {summary.gems.map((g) => (
                <span key={g.id} title={gemText(g)}>
                  <GemMark gem={g} />
                </span>
              ))}
            </div>
          </section>
        ) : null}
        <button ref={button} type="button" className="cave-summary-done" onClick={onClose}>
          Xong
        </button>
      </div>
    </div>,
    document.body,
  );
}

export const doorWords = (door: CaveTripView['doors'][number]): string =>
  door.id === 'lift' ? 'Thang Máy' : ROOM_KINDS[door.kind].name;

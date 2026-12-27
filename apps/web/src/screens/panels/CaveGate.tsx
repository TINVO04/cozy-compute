import {
  armInHand,
  ART_SKILLS,
  DROPS,
  GUARDIAN_ARTS,
  ABYSS,
  ABYSS_FROM_FLOOR,
  abyssOpen,
  CAVE_REGIONS,
  CAVE_SEALS,
  NO_ARTS,
  sealLevel,
  type CaveArts,
  GEM_ELEMENT_IDS,
  GEM_ELEMENTS,
  getCaveWeapon,
  GUARDIAN_TRICKS,
  wrathRules,
  guardianName,
  RAID,
  regionOpen,
  STARTING_GEMS,
  weeklyTrip,
  WORLD_BOSS,
  WORLD_BOSS_TITLE,
  type WorldBossGate,
  type CaveSnapshot,
  type GemElement,
} from '@cozy/game-data';
import {
  ArrowDown,
  BookOpen,
  Check,
  Crown,
  Lock,
  Map as MapIcon,
  Skull,
  Soup,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { guardianFace, regionView } from '../../art/cave-view';
import { useCave, type CaveShopTab } from '../../game/cave-state';
import { net } from '../../game/net';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { useFocusKept } from '../../ui/focus';
import { useCaveTrade } from './cave-trade';
import { ArtsBoard, rarely } from './ArtsBoard';
import { ELEMENT_ICONS } from './CaveBag';
import { CaveBook, CaveKitchen, TodayInTheCave } from './CaveCamp';
import { CaveParty } from './CaveParty';
import { HeadTabs, type HeadTab } from './CaveSmith';
import { CaveWeek } from './CaveWeek';
import { SdvShopFrame } from './SdvShopShell';
import './cave-gate.css';

type GateTab = Exclude<CaveShopTab, 'forge'>;
const TABS: readonly HeadTab<GateTab>[] = [
  { id: 'map', label: 'Xuống hang', Icon: MapIcon },
  { id: 'arts', label: 'Võ công', Icon: Swords },
  { id: 'week', label: 'Thử thách tuần', Icon: Trophy },
  { id: 'world', label: 'Trùm thế giới', Icon: Skull },
  { id: 'kitchen', label: 'Bếp lửa', Icon: Soup },
  { id: 'book', label: 'Sổ hang', Icon: BookOpen },
];

/** The gate of the cave: where to go down, and what to do before. Nobody stands behind it. */
export function CaveGate({ state, connected }: { state: CaveSnapshot; connected: boolean }) {
  const asked = useCave((s) => s.shopTab);
  const [tab, setTab] = useState<GateTab>(asked === 'forge' ? 'map' : asked);
  const { busy, note, run } = useCaveTrade();
  const box = useRef<HTMLDivElement>(null);
  useFocusKept(box);
  const close = () => useUi.getState().setPanel(null);
  useEffect(() => {
    useUi.getState().incModalCount();
    box.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      useUi.getState().decModalCount();
      window.removeEventListener('keydown', onKey, true);
    };
  }, []);
  return createPortal(
    <div className="backdrop cave-gate-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div
        ref={box}
        className="cave-gate"
        role="dialog"
        aria-modal="true"
        aria-label="Cổng Hang Ngọc"
        tabIndex={-1}
      >
        <SdvShopFrame
          icon={<ArrowDown size={16} />}
          title="Cổng Hang Ngọc"
          headTabs={
            <HeadTabs tabs={TABS} tab={tab} name="gate" label="Việc trước khi xuống hang" onTab={setTab} />
          }
          wallets={
            <button type="button" className="cave-gate-close" onClick={close} aria-label="Đóng (Esc)">
              <X size={16} aria-hidden="true" />
            </button>
          }
          footer={
            note ? (
              <p role="status" className={`sdv-status-note tone-${note.tone}`}>
                {note.text}
              </p>
            ) : null
          }
        >
          <div
            role="tabpanel"
            id={`gate-panel-${tab}`}
            aria-labelledby={`gate-tab-${tab}`}
            className={`cave-gate-body is-${tab}`}
          >
            {tab === 'map' ? (
              <Descent state={state} connected={connected} onClose={close} />
            ) : tab === 'week' ? (
              <>
                {state.account.weekly ? (
                  <RegionHero region={weeklyTrip(state.account.weekly.week).region} known />
                ) : null}
                <CaveWeek state={state} connected={connected} onClose={close} />
              </>
            ) : tab === 'world' ? (
              <WorldBossDoor gate={state.today?.guardian} connected={connected} />
            ) : tab === 'kitchen' ? (
              <CaveKitchen state={state} busy={busy} onCook={(item) => run({ action: 'cook', item })} />
            ) : tab === 'arts' ? (
              <ArtsBoard
                state={state}
                busy={busy}
                onChoose={(arts) => run({ action: 'arts', arts })}
                onLearn={(item) => run({ action: 'form', item })}
              />
            ) : (
              <CaveBook state={state} />
            )}
          </div>
        </SdvShopFrame>
      </div>
    </div>,
    document.body,
  );
}

const percent = (share: number): string => `${Math.round(share * 100)}%`;
const inWords = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const [h, m] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60)];
  return h ? `${h} giờ ${m} phút` : m ? `${m} phút ${s % 60} giây` : `${s} giây`;
};
const byTheClock = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});

/** The hall of the guardian of the world: when it opens, what it is about, and the way in. */
function WorldBossDoor({ gate, connected }: { gate?: WorldBossGate; connected: boolean }) {
  if (!gate) return <p className="gate-note">Cửa điện đang im lìm. Chờ một chút.</p>;
  const { region, now, opens, comes, ends, over } = gate;
  const open = !over && now >= opens;
  return (
    <section className="gate-region" aria-label="Điện Thủ Hộ">
      <RegionHero region={region} known note="Điện Thủ Hộ · ai cũng vào được, nên đi từ ba người" world />
      <dl className="gate-facts">
        <div>
          <dt>Giờ thức giấc</dt>
          <dd>
            <strong>{byTheClock.format(comes)}</strong>, cửa mở trước {Math.round((comes - opens) / 60_000)}{' '}
            phút. Sau {Math.round((ends - comes) / 60_000)} phút trùm ngủ lại.
          </dd>
        </div>
        <div>
          <dt>Phần thưởng khi hạ được</dt>
          <dd>
            {WORLD_BOSS.essence} Tinh Túy Ngọc cho mỗi người có công. Lần đầu được gọi là “
            {WORLD_BOSS_TITLE.title}”. {percent(DROPS.art * DROPS.world)} rơi ấn chiêu bất kỳ,{' '}
            {percent(DROPS.manual * DROPS.world)} rơi Binh Pháp, {rarely(DROPS.soul * DROPS.world)} rơi Tâm
            Hồn để hóa thân.
          </dd>
        </div>
        <div>
          <dt>Luật trong điện</dt>
          <dd>
            Đánh như dưới hang, đủ võ công, bí kíp và ngọc. Vũ khí nào cũng mạnh như nhau, tôi luyện thì mạnh
            thêm. Mỗi người được phát {WORLD_BOSS.flasks} bình máu.
          </dd>
        </div>
        <div>
          <dt>Khi gục</dt>
          <dd>
            Tự đứng dậy được {RAID.upTimes} lần, sau đó phải có người cứu. Cả đội cùng gục thì trùm hồi{' '}
            {RAID.allDownHeals * 100}% máu. Đồ đạc không mất gì.
          </dd>
        </div>
      </dl>
      <footer>
        <p role="status">
          {over
            ? 'Trùm đã gục rồi. Hẹn lần sau.'
            : !open
              ? `Cửa mở sau ${inWords(opens - now)}.`
              : now < comes
                ? `Cửa đã mở. Trùm thức giấc sau ${inWords(comes - now)}.`
                : `Đang đánh. Còn ${inWords(ends - now)}.`}
        </p>
        <button
          type="button"
          className="gate-go"
          disabled={!connected || !open}
          onClick={() => {
            play('pop');
            net.send('cave:action', { action: 'guardian' });
          }}
        >
          {open ? <Swords size={18} aria-hidden="true" /> : <Lock size={18} aria-hidden="true" />}
          {open ? 'Vào Điện Thủ Hộ' : 'Đang đóng cửa'}
        </button>
      </footer>
    </section>
  );
}

/** The hall at the end of a region, and who waits in it. */
function RegionHero({
  region,
  known,
  note,
  world = false,
}: {
  region: number;
  known: boolean;
  note?: string;
  /** It is about the guardian, not about the way to it. */
  world?: boolean;
}) {
  const { biome, start, end } = CAVE_REGIONS[region - 1]!;
  return (
    <header className="gate-hero" style={{ backgroundImage: `url(${regionView(region)})` }}>
      <img src={guardianFace(region)} alt="" className={`pixel ${known ? '' : 'is-unknown'}`} />
      <div>
        <h3>{world ? guardianName(region) : biome.name}</h3>
        <p>{note ?? `Tầng ${start} đến ${end} · sáu phòng, phòng cuối là ${guardianName(region)}`}</p>
      </div>
    </header>
  );
}

/** The way down, region under region, and all there is to know about the one that is looked at. */
function Descent({
  state,
  connected,
  onClose,
}: {
  state: CaveSnapshot;
  connected: boolean;
  onClose: () => void;
}) {
  const { weapon, highestFloor, lore } = state.account;
  const sent = useCave((s) => s.gateRegion);
  // The deepest one that is open, unless somebody was sent here to look for something.
  const deepest = CAVE_REGIONS.filter((r) => regionOpen(r.region, highestFloor)).length;
  const [region, setRegion] = useState(sent ?? deepest);
  const [element, setElement] = useState<GemElement>(armInHand(weapon, state.account.arts).kind ?? 'fire');
  const [depth, setDepth] = useState(0);
  const { biome } = CAVE_REGIONS[region - 1]!;
  const open = regionOpen(region, highestFloor);
  const wrath = wrathRules(region, depth);
  const arts = state.account.arts ?? NO_ARTS;
  const way = useRef<HTMLOListElement>(null);
  // Side by side on a small screen, the one that is chosen might lie out of sight.
  useEffect(() => {
    way.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [region]);
  const gems = STARTING_GEMS[region - 1]!;
  const left = (r: number) => Math.round((1 - (state.haul[r - 1] ?? 0)) * 100);
  const [mine, meant] = [
    getCaveWeapon(weapon),
    getCaveWeapon((depth ? CAVE_REGIONS.at(-1)! : CAVE_REGIONS[region - 1]!).biome.recommendedWeapon),
  ];
  // At somebody else's camp they choose for all.
  const guest = state.mates !== undefined && !state.host;
  return (
    <>
      <nav className="gate-way" aria-label="Sáu vùng của hang">
        <ol ref={way}>
          {CAVE_REGIONS.map((r) => {
            const reach = regionOpen(r.region, highestFloor);
            const beaten = lore?.guardians.includes(r.region);
            return (
              <li key={r.region}>
                <button
                  type="button"
                  className={reach ? '' : 'is-locked'}
                  style={{ '--gate-color': r.biome.palette.accent } as CSSProperties}
                  aria-pressed={region === r.region}
                  onClick={() => {
                    play('click');
                    setRegion(r.region);
                    setDepth(0);
                  }}
                >
                  <span className="gate-mark" aria-hidden="true">
                    {reach ? r.region : <Lock size={14} />}
                  </span>
                  <span>
                    <strong>{r.biome.name}</strong>
                    <small>
                      {!reach
                        ? `Hạ ${guardianName(r.region - 1)} để mở`
                        : left(r.region)
                          ? `Hôm nay còn ${left(r.region)}% quặng`
                          : 'Hết quặng, chỉ còn Tinh Túy'}
                    </small>
                  </span>
                  {beaten ? <Crown size={14} aria-label="Đã từng hạ trùm" /> : null}
                </button>
              </li>
            );
          })}
        </ol>
        <CaveParty state={state} connected={connected} />
      </nav>
      <section className="gate-region" aria-label={biome.name}>
        <RegionHero region={region} known={open} />
        <dl className="gate-facts">
          <div>
            <dt>Tuyệt kỹ của trùm</dt>
            <dd>
              <strong>{wrath.name}</strong> quét khắp phòng. {wrath.hint}.
            </dd>
          </div>
          <div>
            <dt>Mẹo đánh trùm</dt>
            <dd>{GUARDIAN_TRICKS[region - 1]}.</dd>
          </div>
          <div>
            <dt>Trùm có thể rơi</dt>
            <dd>
              Ấn{' '}
              {GUARDIAN_ARTS[region - 1]!.map((id) => ART_SKILLS.find((s) => s.id === id)!.name).join(', ')}{' '}
              <strong>{percent(DROPS.art)}</strong> · Binh Pháp <strong>{percent(DROPS.manual)}</strong> · Tâm
              Hồn <strong>{rarely(DROPS.soul)}</strong>
            </dd>
          </div>
          <div>
            <dt>Vũ khí</dt>
            <dd className={mine.damage >= meant.damage ? 'is-fine' : 'is-weak'}>
              {mine.damage >= meant.damage ? (
                <>
                  <Check size={13} aria-hidden="true" /> {mine.name} đủ sức cho vùng này.
                </>
              ) : (
                `${mine.name} hơi yếu, nên mạnh cỡ ${meant.name}.`
              )}
            </dd>
          </div>
        </dl>
        {gems ? (
          <fieldset className="gate-gems">
            <legend>Được phát sẵn {gems} viên ngọc. Chọn hệ:</legend>
            <div>
              {GEM_ELEMENT_IDS.map((id) => {
                const Icon = ELEMENT_ICONS[id];
                return (
                  <button
                    key={id}
                    type="button"
                    className="sdv-tab"
                    aria-pressed={element === id}
                    onClick={() => {
                      play('click');
                      setElement(id);
                    }}
                  >
                    <Icon size={14} color={GEM_ELEMENTS[id].color} aria-hidden="true" />{' '}
                    {GEM_ELEMENTS[id].name}
                  </button>
                );
              })}
            </div>
            <p>Gom đủ ba viên cùng hệ: {GEM_ELEMENTS[element].resonance}</p>
          </fieldset>
        ) : (
          <p className="gate-note">Vùng đầu chưa phát ngọc. Xong mỗi phòng săn quái được chọn một viên.</p>
        )}
        {highestFloor >= ABYSS_FROM_FLOOR ? (
          <Abyss region={region} depth={depth} arts={arts} highestFloor={highestFloor} onDepth={setDepth} />
        ) : null}
        <TodayInTheCave state={state} />
        <footer>
          <p>Hạ trùm rồi lên thang máy thì mang được hết đồ về. Gục giữa đường mất một nửa.</p>
          <button
            type="button"
            className="gate-go"
            disabled={!connected || !open || guest || state.floor !== 0}
            onClick={() => {
              play('pop');
              net.send('cave:action', {
                action: 'start_trip',
                region,
                element,
                ...(depth ? { depth } : {}),
              });
              onClose();
            }}
          >
            {!open ? <Lock size={18} aria-hidden="true" /> : <ArrowDown size={18} aria-hidden="true" />}
            {!open
              ? 'Chưa mở'
              : guest
                ? 'Chờ chủ trại chọn vùng'
                : state.mates?.length
                  ? 'Cả đội xuống hang'
                  : depth
                    ? `Xuống Vực ${depth}`
                    : 'Xuống hang'}
          </button>
        </footer>
      </section>
    </>
  );
}

/** How deep to go: every step keeps what the one before had and adds something of its own. */
function Abyss({
  region,
  depth,
  arts,
  highestFloor,
  onDepth,
}: {
  region: number;
  depth: number;
  arts: CaveArts;
  highestFloor: number;
  onDepth: (depth: number) => void;
}) {
  const been = arts.depth[region] ?? 0;
  const seal = CAVE_SEALS[region - 1]!;
  const [now, next] = [sealLevel(been), sealLevel(depth)];
  return (
    <section className="gate-abyss" aria-label="Vực">
      <h4>
        <Skull size={15} aria-hidden="true" /> Độ khó
      </h4>
      <div role="group" aria-label="Chọn độ khó">
        {[0, ...ABYSS.map((_, i) => i + 1)].map((d) => {
          const can = abyssOpen(arts, region, d, highestFloor);
          return (
            <button
              key={d}
              type="button"
              className="sdv-tab"
              aria-pressed={depth === d}
              disabled={!can}
              title={can ? undefined : `Hạ trùm ở Vực ${d - 1} trước`}
              onClick={() => {
                play('click');
                onDepth(d);
              }}
            >
              {can ? null : <Lock size={12} aria-hidden="true" />}
              {d ? `Vực ${d}` : 'Thường'}
              {d && d <= been ? <Check size={13} aria-label="đã qua" /> : null}
            </button>
          );
        })}
      </div>
      {depth ? (
        <>
          <ul>
            {ABYSS.slice(0, depth).map((rule) => (
              <li key={rule.text}>{rule.text}</li>
            ))}
          </ul>
          <p>
            Tinh Túy nhiều hơn {depth * 40}%.
            {next > now
              ? ` Hạ trùm được ${seal.name}${next > 1 ? ` cấp ${next}` : ''}: ${seal.text(seal.values[next - 1]!)}`
              : ''}
          </p>
        </>
      ) : null}
    </section>
  );
}

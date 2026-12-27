import {
  BOATS,
  boatPerkLabel,
  normalizeBoatId,
  onRoad,
  personOf,
  TOWN_ROADS,
  WEAR_PLACES,
  type Appearance,
  type ClothingSlot,
} from '@cozy/game-data';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, ChevronLeft, ChevronRight, FlaskConical, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { boatIcon, itemIcon } from '../art/items';
import { net } from '../game/net';
import { activeWorldScene, setLocalAppearance, setLocalHeldFish, strikeNow, walkTo } from '../game/scenes';
import { api, type Me, type ShopItem } from '../lib/api';
import { qk } from '../lib/queries';
import { useUi } from '../lib/store';
import { PersonHairTab, PersonWearTab, PickCard } from '../ui/PersonEditor';
import { Button, toastError } from '../ui/primitives';
import { SoulBench } from './SoulBench';
import './test-bench.css';

const TABS = [
  ['vehicle', 'Xe'],
  ['boat', 'Thuyền'],
  ['clothes', 'Quần áo'],
  ['body', 'Tóc'],
  ['hand', 'Cầm, đeo'],
  ['act', 'Động tác'],
  ['soul', 'Hóa thân'],
] as const;
const fleet = Object.values(BOATS).sort((a, b) => b.coinPrice - a.coinPrice);
const HAND: [ClothingSlot, string][] = [
  ['sword', 'Vũ khí'],
  ['rod', 'Cần câu'],
  ...(Object.entries(WEAR_PLACES) as [ClothingSlot, string][]),
];
const EMOTES = [
  ['wave', 'Vẫy tay'],
  ['laugh', 'Cười'],
  ['dance', 'Nhảy'],
  ['angry', 'Giận'],
  ['sleep', 'Ngủ'],
] as const;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const mine = () =>
  (
    net.room?.state as { players?: Map<string, { vehicle?: string; x: number; y: number }> } | undefined
  )?.players?.get(net.room?.sessionId ?? '');
const until = async (ready: () => boolean, ms: number) => {
  for (const end = Date.now() + ms; Date.now() < end; await pause(80)) if (ready()) return true;
  return ready();
};

/**
 * Trying everything on without shopping for it. Only in builds made with VITE_TEST_TOOLS, and it can do nothing the
 * player could not: the server still refuses what the account does not own.
 */
export default function TestBench({ me }: { me: Me }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('vehicle');
  const [note, setNote] = useState('');
  const room = useUi((s) => s.room.kind);
  const activity = useUi((s) => s.activity);
  const [changingBoat, setChangingBoat] = useState(false);
  const turn = useRef(0);
  const shop = useQuery({
    queryKey: qk.shop,
    queryFn: () => api<ShopItem[]>('/shop'),
    staleTime: 30_000,
    enabled: open,
  });
  const show = (appearance: Appearance) => {
    setLocalAppearance(appearance);
    qc.setQueryData(qk.me, (old: Me | undefined) => (old ? { ...old, appearance } : old));
  };
  const equip = async (slot: ClothingSlot, itemId: string | null) => {
    const r = await api<{ appearance: Appearance }>('/inventory/equip', { body: { slot, itemId } });
    show(r.appearance);
    qc.setQueryData(qk.shop, (old: ShopItem[] | undefined) =>
      old?.map((i) => (i.slot === slot ? { ...i, equipped: i.id === itemId } : i)),
    );
    // Some things push others off, which only the server knows.
    void qc.invalidateQueries({ queryKey: qk.shop });
  };
  const attempt = (work: () => Promise<unknown>) =>
    void work().catch((err) => {
      setNote('');
      toastError(err, 'Không đổi được');
    });
  const picked = (slot: ClothingSlot) => shop.data?.find((i) => i.slot === slot && i.equipped)?.id ?? null;
  const items = (slot: ClothingSlot) => shop.data?.filter((i) => i.slot === slot) ?? [];
  const ownedBoats = new Set(
    items('boat')
      .filter((i) => i.owned > 0)
      .map((i) => i.id),
  );
  const currentBoat = normalizeBoatId(me.appearance.boat);
  const boatLocked = changingBoat || Boolean(activity);
  const afloat = room === 'ocean';
  const changeBoat = (id: string | null) =>
    attempt(async () => {
      if (boatLocked || (afloat && !id)) return;
      ++turn.current;
      setChangingBoat(true);
      try {
        await equip('boat', id);
      } finally {
        setChangingBoat(false);
      }
    });
  const cycleBoat = (by: number) => {
    const available = fleet.filter((b) => ownedBoats.has(b.id));
    const index = available.findIndex((b) => b.id === currentBoat);
    const next =
      index < 0 ? (by > 0 ? 0 : available.length - 1) : (index + by + available.length) % available.length;
    if (available[next]) changeBoat(available[next].id);
  };

  /** Puts the player on the vehicle, walking to the nearest road first when needed. */
  const ride = async (id: string) => {
    const now = ++turn.current;
    setNote('');
    await equip('vehicle', id);
    if (useUi.getState().room.kind !== 'town') return setNote('Về phố để lên xe.');
    await until(() => !mine()?.vehicle, 1500);
    const at = mine();
    if (at && !onRoad(at.x, at.y)) {
      // Well inside the lane: walking stops a little short of where it is sent.
      const inside = (from: number, long: number, v: number) => {
        const edge = Math.min(long / 2, 32);
        return Math.min(from + long - edge, Math.max(from + edge, v));
      };
      const near = TOWN_ROADS.map((r) => ({
        x: inside(r.x, r.w, at.x),
        y: inside(r.y, r.h, at.y),
      })).sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))[0]!;
      setNote('Đang đi ra lòng đường để lên xe…');
      walkTo(near);
      await until(() => now !== turn.current || Boolean(mine() && onRoad(mine()!.x, mine()!.y)), 15_000);
    }
    if (now !== turn.current) return;
    await pause(250);
    if (!mine()?.vehicle) net.send('vehicle:toggle', {});
    const riding = await until(() => Boolean(mine()?.vehicle), 2500);
    setNote(
      riding ? 'Bấm W A S D để lái thử bốn hướng, V để xuống xe.' : 'Chưa lên được xe, bấm lại lần nữa.',
    );
  };
  const take = (slot: ClothingSlot, id: string | null) =>
    attempt(() => (slot === 'vehicle' && id ? ride(id) : equip(slot, id)));
  const step = (slot: ClothingSlot, by: number) => {
    const all = items(slot).filter((i) => i.owned > 0);
    if (!all.length) return;
    const at = all.findIndex((i) => i.id === picked(slot));
    take(slot, all[(at + by + all.length) % all.length]!.id);
  };
  const wear = (person: NonNullable<Appearance['person']>) =>
    attempt(async () => {
      show({ ...me.appearance, person });
      const saved = await api<Me>('/me/profile', {
        method: 'PUT',
        body: { appearance: { ...me.appearance, person }, statusText: me.statusText },
      });
      qc.setQueryData(qk.me, saved);
    });
  const light = (hour: number | null) =>
    attempt(() =>
      api('/admin/weather', {
        method: 'PUT',
        body: hour === null ? { enabled: false } : { enabled: true, solarHour: hour, condition: 'clear' },
      }),
    );
  const grid = (slot: ClothingSlot) => (
    <div className="pick-grid">
      <PickCard
        name="Không"
        picture={<Ban size={24} aria-hidden="true" />}
        picked={picked(slot) === null}
        onPick={() => take(slot, null)}
      />
      {items(slot).map((i) => (
        <PickCard
          key={i.id}
          name={i.name}
          picture={<img src={itemIcon(i.sprite, i.type, i.size, 3)} alt="" className="is-item" />}
          picked={i.equipped}
          disabled={!i.owned}
          onPick={() => take(slot, i.id)}
        />
      ))}
    </div>
  );
  const cycle = (slot: ClothingSlot) => (
    <div className="bench-row">
      <Button size="sm" onClick={() => step(slot, -1)}>
        <ChevronLeft size={15} /> Trước
      </Button>
      <Button size="sm" onClick={() => step(slot, 1)}>
        Sau <ChevronRight size={15} />
      </Button>
    </div>
  );

  // Leave the full fishing HUD and the water clickable; restore the same tab when fishing ends.
  if (tab === 'boat' && activity === 'fishing') return null;
  if (!open)
    return (
      <button type="button" className="bench-open" onClick={() => setOpen(true)}>
        <FlaskConical size={16} aria-hidden="true" /> Thử đồ
      </button>
    );
  return (
    // Keeping the focus where it was lets the player walk while trying things on.
    <aside
      className="bench"
      aria-label="Thử đồ"
      onMouseDown={(e) => {
        if (!(e.target as HTMLElement).closest('input')) e.preventDefault();
      }}
    >
      <header>
        <strong>Thử đồ</strong>
        <button type="button" aria-label="Đóng bảng thử đồ" onClick={() => setOpen(false)}>
          <X size={17} />
        </button>
      </header>
      <div className="bench-tabs" role="tablist" aria-label="Loại đồ">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {note && tab === 'vehicle' ? <p role="status">{note}</p> : null}
      <div className="bench-body">
        {tab === 'vehicle' ? (
          <>
            {cycle('vehicle')}
            {grid('vehicle')}
          </>
        ) : tab === 'boat' ? (
          <section className="bench-fleet">
            <div className="bench-row">
              <Button size="sm" disabled={boatLocked || !ownedBoats.size} onClick={() => cycleBoat(-1)}>
                <ChevronLeft size={14} /> Trước
              </Button>
              <Button size="sm" disabled={boatLocked || !ownedBoats.size} onClick={() => cycleBoat(1)}>
                Sau <ChevronRight size={14} />
              </Button>
              {afloat ? (
                <Button size="sm" disabled={boatLocked} onClick={() => attempt(() => net.goTown('ocean'))}>
                  Về phố
                </Button>
              ) : currentBoat ? (
                <Button size="sm" disabled={boatLocked} onClick={() => changeBoat(null)}>
                  Cất
                </Button>
              ) : null}
            </div>
            <p role="status">
              {activity
                ? 'Kết thúc hoạt động trước khi đổi thuyền.'
                : changingBoat
                  ? 'Đang đổi thuyền…'
                  : afloat
                    ? 'WASD hoặc phím mũi tên để lái. Chọn thuyền khác ngay trên sông.'
                    : currentBoat
                      ? BOATS[currentBoat]?.name
                      : 'Chọn thuyền rồi bấm Ra sông lái thử.'}
            </p>
            {afloat ? (
              <Button
                size="sm"
                variant="primary"
                disabled={boatLocked || !currentBoat}
                onClick={() => useUi.getState().setActivity('fishing')}
              >
                Câu thử
              </Button>
            ) : (
              <Button
                size="sm"
                variant="primary"
                disabled={boatLocked || !currentBoat}
                onClick={() => attempt(() => net.goOcean())}
              >
                Ra sông lái thử
              </Button>
            )}
            {shop.isLoading ? (
              <p>Đang tải kho thuyền…</p>
            ) : shop.isError ? (
              <Button size="sm" onClick={() => void shop.refetch()}>
                Tải lại kho thuyền
              </Button>
            ) : (
              <>
                {fleet.some((boat) => !ownedBoats.has(boat.id)) && (
                  <p>Thiếu thuyền? Đăng xuất rồi đăng nhập lại trên bản thử để nhận mẫu mới.</p>
                )}
                <div className="bench-boat-list">
                  {fleet.map((boat) => (
                    <button
                      key={boat.id}
                      type="button"
                      className="bench-boat"
                      aria-pressed={currentBoat === boat.id}
                      disabled={boatLocked || !ownedBoats.has(boat.id)}
                      onClick={() => changeBoat(boat.id)}
                    >
                      <img src={boatIcon(boat.id)} alt="" />
                      <span>
                        <strong>{boat.name}</strong>
                        <small>
                          {ownedBoats.has(boat.id) ? boat.speed + ' px/s' : 'Chưa có trong kho'}
                          {boat.seaZoneAccess === 'abyss' && ' · Biển sâu'}
                        </small>
                        {boat.perk && <small className="bench-perk">{boatPerkLabel(boat)}</small>}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>
        ) : tab === 'clothes' ? (
          <PersonWearTab look={personOf(me.appearance.person, me.id)} onChange={wear} />
        ) : tab === 'body' ? (
          <PersonHairTab look={personOf(me.appearance.person, me.id)} onChange={wear} />
        ) : tab === 'hand' ? (
          HAND.map(([slot, label]) => (
            <section key={slot}>
              <h4>{label}</h4>
              {grid(slot)}
            </section>
          ))
        ) : tab === 'soul' ? (
          <SoulBench room={room} />
        ) : (
          <>
            <section>
              <h4>Dáng</h4>
              <div className="bench-row">
                <Button size="sm" onClick={() => activeWorldScene?.toggleSitting()}>
                  Ngồi, đứng
                </Button>
                <Button size="sm" onClick={() => useUi.getState().setCombat(!useUi.getState().combat)}>
                  Thủ thế
                </Button>
                <Button size="sm" onClick={() => strikeNow('light')}>
                  Đánh
                </Button>
                <Button size="sm" onClick={() => strikeNow('heavy')}>
                  Đòn mạnh
                </Button>
                <Button size="sm" onClick={() => strikeNow('secret')}>
                  Bí kíp
                </Button>
              </div>
            </section>
            <section>
              <h4>Biểu cảm</h4>
              <div className="bench-row">
                {EMOTES.map(([id, label]) => (
                  <Button key={id} size="sm" onClick={() => net.send('emote', { emote: id })}>
                    {label}
                  </Button>
                ))}
              </div>
            </section>
            <section>
              <h4>Bụng</h4>
              <div className="bench-row">
                <Button size="sm" onClick={() => useUi.getState().setPoopUrge(100)}>
                  Đầy bụng (6 giây sau nổ)
                </Button>
                <Button size="sm" onClick={() => useUi.getState().resetPoopUrge()}>
                  Hết mắc
                </Button>
              </div>
            </section>
            <section>
              <h4>Giơ cá (chỉ mình bạn thấy)</h4>
              <div className="bench-row">
                <Button size="sm" onClick={() => setLocalHeldFish({ speciesId: 'office_carp', sizeCm: 30 })}>
                  Nhỏ
                </Button>
                <Button
                  size="sm"
                  onClick={() => setLocalHeldFish({ speciesId: 'catfish_giant', sizeCm: 110 })}
                >
                  To
                </Button>
                <Button
                  size="sm"
                  onClick={() => setLocalHeldFish({ speciesId: 'great_white_shark', sizeCm: 420 })}
                >
                  Khổng lồ
                </Button>
                <Button size="sm" onClick={() => setLocalHeldFish(null)}>
                  Cất
                </Button>
              </div>
            </section>
            {me.role === 'admin' ? (
              <section>
                <h4>Trời</h4>
                <div className="bench-row">
                  <Button size="sm" onClick={() => light(12)}>
                    Ban ngày
                  </Button>
                  <Button size="sm" onClick={() => light(22)}>
                    Ban đêm
                  </Button>
                  <Button size="sm" onClick={() => light(null)}>
                    Giờ thật
                  </Button>
                </div>
              </section>
            ) : null}
          </>
        )}
      </div>
    </aside>
  );
}

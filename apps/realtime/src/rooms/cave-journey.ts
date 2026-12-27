import {
  BAG_ESSENCE_MAX,
  caveMods,
  type CaveMods,
  type DishId,
  type OmenId,
  type ReactionId,
  type SkyId,
  bagValue,
  CARRY_MAX,
  CARRY_STEP,
  carryEssence,
  CAVE_REGIONS,
  CAVE_RESOURCES,
  emptyBag,
  gemDef,
  gemText,
  GEM_ELEMENTS,
  HAUL_BY_ROOM,
  haulBetween,
  rollDoors,
  rollGems,
  roomEssence,
  roomFloor,
  roomPlan,
  regionStart,
  setGem,
  startingGems,
  splitBag,
  TRIP_ROOMS,
  type CaveBag,
  type CaveDoor,
  type CaveGem,
  type CaveOffer,
  type CaveOption,
  type CaveResource,
  type CaveRoomKind,
  type ArmInHand,
  type CaveWeapon,
  type GemElement,
  type GemId,
  type TripEnd,
  caveWeekKey,
  clockText,
  omenOf,
  seededRng,
  WEEK_FLASKS,
  weeklyTrip,
} from '@cozy/game-data';

/** All that has to be remembered of an expedition to go on with it after the line, or the server, has dropped. */
export interface JourneyState {
  id: string;
  region: number;
  /** How deep in the Abyss, 0 on an ordinary way. */
  depth?: number;
  room: number;
  door: CaveDoor;
  past: Pick<CaveDoor, 'kind' | 'goal'>[];
  seen: CaveRoomKind[];
  /** The doors this room has shown, so that they are the same ones after the line has dropped. */
  ahead?: { room: number; doors: CaveDoor[] };
  layoutFloor: number;
  gems: CaveGem[];
  bag: CaveBag;
  carry: number;
  /** What this region has put into the bag so far, in Coin. */
  worth: number;
  hp: number;
  energy: number;
  rooms: number;
  best: number;
  /** How often a bag was sent up; every one goes by a name of its own. */
  sent: number;
  /** How often the expedition was taken up again after the line had dropped. */
  resumed: number;
  /** What was eaten, what the day was like when it began, and how often gems may still be changed. */
  dish?: DishId | null;
  omen?: OmenId | null;
  sky?: SkyId | null;
  rerolls?: number;
  /** What goes into the book when it is over. */
  found?: { gems: GemId[]; foes: string[]; reactions: ReactionId[] };
  /** The challenge of the week: nothing is carried home from it but the time it took. */
  week?: { key: string; startedAt: number; ms: number | null; flasks: number };
}

/** What a choice does to whoever made it; the room sees to it. */
export interface Outcome {
  heal?: number;
  hurt?: number;
  potion?: boolean;
  /** Somebody has been dug out. */
  saved?: boolean;
  text: string;
  /** Only from the lift. */
  lift?: 'home' | 'send' | 'carry';
}

const copy = <T>(value: T): T => structuredClone(value);

/** An expedition: where it is, what it has found and what it may choose. It knows nothing of blows and foes. */
export class Journey {
  offer: CaveOffer | null = null;
  private offers = 0;
  /** What the trader of this room has on the table. Asking again does not bring another. */
  private stall: CaveGem | null = null;
  private lastRoll: { weapon: CaveWeapon | ArmInHand; count: number; level: 1 | 2 } | null = null;
  readonly mods: CaveMods;

  constructor(
    readonly state: JourneyState,
    /** Share of every room's haul taken today, by `region:room`. */
    readonly taken: Map<string, number>,
    private readonly rng: () => number,
  ) {
    this.mods = caveMods(state.dish, state.omen, state.sky);
  }

  get found(): NonNullable<JourneyState['found']> {
    return (this.state.found ??= { gems: [], foes: [], reactions: [] });
  }
  /** Writes something down that was met for the first time on this way. */
  meet<K extends 'gems' | 'foes' | 'reactions'>(what: K, id: NonNullable<JourneyState['found']>[K][number]) {
    const list = this.found[what] as string[];
    if (!list.includes(id)) list.push(id);
  }

  static begin(
    id: string,
    region: number,
    element: GemElement,
    taken: Map<string, number>,
    rng: () => number,
    day: Pick<JourneyState, 'dish' | 'omen' | 'sky' | 'depth'> = {},
  ): Journey {
    const door: CaveDoor = { id: 'door-0', kind: 'hunt', goal: 'waves' };
    return new Journey(
      {
        id,
        region,
        room: 0,
        door,
        past: [],
        seen: ['hunt'],
        layoutFloor: regionStart(region),
        // Down in the Abyss every region is as hard as the last one, so nobody sets out with less.
        gems: startingGems(day.depth ? CAVE_REGIONS.length : region, element, rng),
        bag: emptyBag(),
        carry: 0,
        worth: 0,
        hp: 0,
        energy: 50,
        rooms: 0,
        best: 0,
        sent: 0,
        resumed: 0,
        ...day,
        rerolls: caveMods(day.dish, day.omen, day.sky).rerolls,
      },
      taken,
      rng,
    );
  }

  /** The challenge of the week: the same way, the same gems and the same omen for everybody. */
  static challenge(id: string, now: number, taken: Map<string, number>, rng: () => number): Journey {
    const key = caveWeekKey(now);
    const { region, element, doors } = weeklyTrip(key);
    const dice = seededRng(`start:${key}`);
    const journey = Journey.begin(id, region, element, taken, rng, { omen: omenOf(key).id });
    Object.assign(journey.state, {
      door: doors[0]!,
      gems: startingGems(region, element, dice),
      week: { key, startedAt: now, ms: null, flasks: WEEK_FLASKS },
    });
    return journey;
  }

  /** From what was written down, or null when that makes no sense. */
  static restore(text: string | null, taken: Map<string, number>, rng: () => number): Journey | null {
    if (!text) return null;
    try {
      const s = JSON.parse(text) as JourneyState;
      const whole =
        typeof s.id === 'string' &&
        s.region >= 1 &&
        s.region <= CAVE_REGIONS.length &&
        s.room >= 0 &&
        s.room < TRIP_ROOMS &&
        Array.isArray(s.gems) &&
        s.gems.every((g) => gemDef(g.id)) &&
        CAVE_RESOURCES.every((r) => Number.isInteger(s.bag.resources[r.id]));
      return whole ? new Journey(s, taken, rng) : null;
    } catch {
      return null;
    }
  }

  get floor(): number {
    return roomFloor(this.state.region, this.state.room);
  }
  private get key(): string {
    return `${this.state.region}:${this.state.room}`;
  }
  /** Whether this room's haul has already been taken today, at least in part. */
  get repeated(): boolean {
    return (this.taken.get(this.key) ?? 0) >= 1;
  }

  /** Puts the room's haul into the bag up to `share` of it, and tells what was new. */
  earn(share: number): Partial<Record<CaveResource, number>> {
    if (this.state.week) return {};
    const { region, room, bag } = this.state;
    const before = this.taken.get(this.key) ?? 0;
    const upTo = Math.min(1, share);
    if (upTo <= before) return {};
    const [from, to] = [HAUL_BY_ROOM[room]!, HAUL_BY_ROOM[room + 1]!];
    const got = haulBetween(region, from + (to - from) * before, from + (to - from) * upTo);
    this.taken.set(this.key, upTo);
    const out: Partial<Record<CaveResource, number>> = {};
    for (const { id } of CAVE_RESOURCES) {
      if (!got[id]) continue;
      bag.resources[id] += got[id];
      out[id] = got[id];
    }
    this.state.worth += bagValue({ resources: got, essence: 0 });
    return out;
  }

  addEssence(amount: number): number {
    if (this.state.week) return 0;
    const { bag } = this.state;
    const n = Math.max(0, Math.min(Math.round(amount), BAG_ESSENCE_MAX - bag.essence));
    bag.essence += n;
    return n;
  }
  /** Essence for a finished room: more where the ore is gone for today. */
  essenceHere(repeated: boolean): number {
    const { region, door } = this.state;
    const each = roomEssence(region);
    const base = repeated ? each * 2 : Math.max(1, Math.floor(each / 2));
    return (
      base + (door.kind === 'elite' || door.kind === 'puzzle' ? each : door.kind === 'boss' ? each * 2 : 0)
    );
  }

  doors(): CaveDoor[] {
    const s = this.state;
    if (s.room >= TRIP_ROOMS - 1) return [];
    if (s.week) return [weeklyTrip(s.week.key).doors[s.room + 1]!];
    if (s.ahead?.room === s.room) return s.ahead.doors;
    const doors = rollDoors(this.rng, s.room + 1, [...s.past, s.door], s.seen);
    s.seen.push(...doors.map((d) => d.kind));
    s.ahead = { room: s.room, doors };
    return doors;
  }

  /** Through a door. The next room never has the rocks of this one. */
  through(door: CaveDoor): void {
    const s = this.state;
    s.past.push({ kind: s.door.kind, ...(s.door.goal ? { goal: s.door.goal } : {}) });
    s.door = door;
    s.room++;
    this.otherRocks();
    // The guardian, the riddles and the quiet rooms have a place of their own.
    s.layoutFloor = roomPlan(s.region, door.kind) ?? s.layoutFloor;
    this.leaveRoom();
  }
  /** Goes where somebody else goes; what was found on the way stays one's own. */
  follow(other: JourneyState): void {
    const { region, room, door, past, seen, layoutFloor } = copy(other);
    Object.assign(this.state, { region, room, door, past, seen, layoutFloor, ahead: undefined });
    this.leaveRoom();
  }
  private leaveRoom() {
    this.offer = null;
    this.stall = null;
  }
  private otherRocks() {
    const s = this.state;
    const start = regionStart(s.region);
    const others = [0, 1, 2].map((i) => start + i).filter((f) => f !== s.layoutFloor);
    s.layoutFloor = others[Math.floor(this.rng() * others.length)]!;
  }

  /** What the lift pays for having carried the bag through this region. Paid once. */
  private carryPay(): number {
    const pay = carryEssence(this.state.worth, this.state.carry);
    this.state.worth = 0;
    return this.addEssence(pay);
  }

  /** On into the next region, with the bag or without, so deep into the Abyss. Returns what goes up. */
  descend(withBag: boolean, depth = this.state.depth ?? 0): CaveBag | null {
    const s = this.state;
    this.carryPay();
    s.depth = depth;
    let up: CaveBag | null = null;
    if (withBag) s.carry = Math.min(CARRY_MAX, s.carry + CARRY_STEP);
    else {
      up = s.bag;
      s.bag = emptyBag();
      s.carry = 0;
      s.sent++;
    }
    s.region++;
    s.room = 0;
    s.past = [];
    s.seen = ['hunt'];
    s.door = { id: 'door-0', kind: 'hunt', goal: 'waves' };
    this.otherRocks();
    this.leaveRoom();
    return up;
  }

  finish(end: TripEnd): { kept: CaveBag; lost: CaveBag } {
    if (end === 'home') this.carryPay();
    this.offer = null;
    return splitBag(this.state.bag, end);
  }

  // -------------------------------------------------------------- choices

  private put(kind: CaveOffer['kind'], title: string, text: string, options: CaveOption[]) {
    this.offer = { id: `${this.state.id}-${++this.offers}`, kind, title, text, options };
  }

  offerGems(weapon: CaveWeapon | ArmInHand, count = 3, level: 1 | 2 = 1) {
    const gems = rollGems(this.rng, this.state.gems, weapon, count, level, this.mods.lean);
    if (!gems.length) return;
    this.lastRoll = { weapon, count, level };
    const { rerolls = 0 } = this.state;
    this.put('gem', 'Chọn Một Viên Ngọc', 'Khảm vào vũ khí tới hết chuyến đi.', [
      ...gems.map((gem) => this.gemOption(gem)),
      ...(rerolls > 0
        ? [{ id: 'reroll', title: 'Đổi viên khác', text: `Chè Bắp: còn ${rerolls} lần trong chuyến này.` }]
        : []),
    ]);
  }
  private gemOption(gem: CaveGem, id = `gem:${gem.id}`): CaveOption {
    const def = gemDef(gem.id);
    return { id, title: def.name, text: gemText(gem), gem };
  }

  /** `depth` is how deep it goes on: no deeper than everybody has opened the next region. */
  offerLift(depth = this.state.depth ?? 0) {
    const { week } = this.state;
    if (week) {
      const text = week.ms ? `Thời gian: ${clockText(week.ms)}.` : 'Thử thách kết thúc ở đây.';
      this.put('lift', 'Thang Máy Đã Tới', text, [
        { id: 'home', title: 'Lên thang máy về', text: 'Xem mình đứng thứ mấy trong tuần.' },
      ]);
      return;
    }
    const last = this.state.region >= CAVE_REGIONS.length;
    const from = this.state.depth ?? 0;
    const next = `${CAVE_REGIONS[this.state.region]?.biome.name}${depth ? `, Vực ${depth}` : ''}${
      depth < from ? ' (vùng này chưa mở sâu hơn)' : ''
    }`;
    const carry = Math.min(CARRY_MAX, this.state.carry + CARRY_STEP);
    this.put('lift', 'Thang Máy Đã Tới', 'Chọn đường đi tiếp của chuyến này.', [
      { id: 'home', title: 'Lên thang máy về', text: 'Mang hết túi đồ về, không mất gì.' },
      ...(last
        ? []
        : [
            { id: 'send', title: 'Gửi túi về, đi tiếp', text: `Túi đồ an toàn. Xuống ${next}.` },
            {
              id: 'carry',
              title: 'Mang túi đi tiếp',
              text: `Xuống ${next}. Thưởng thêm ${carry * 100}% bằng Tinh Túy, nhưng gục thì mất một nửa túi.`,
            },
          ]),
    ]);
  }

  /** What stands in a room without foes. */
  offerHere(weapon: CaveWeapon | ArmInHand) {
    const { region, door, gems, bag } = this.state;
    if (door.kind === 'rest') {
      this.put('rest', 'Suối Nghỉ', 'Chỉ đủ sức làm một việc.', [
        { id: 'drink', title: 'Uống nước suối', text: 'Hồi 40% máu tối đa.' },
        ...gems
          .filter((g) => g.level < 3)
          .map((g) => {
            const up = { id: g.id, level: (g.level + 1) as CaveGem['level'] };
            return { ...this.gemOption(up, `raise:${g.id}`), title: `Nâng ${gemDef(g.id).name}` };
          }),
      ]);
    } else if (door.kind === 'trader') {
      const poor = (cost: number) => (bag.essence < cost ? `Cần ${cost} Tinh Túy` : undefined);
      const [potion, stone] = [region * 2, region * 3];
      const gem = (this.stall ??= rollGems(this.rng, gems, weapon, 1, 2, this.mods.lean)[0] ?? null);
      this.put('trader', 'Lái Buôn Trong Hang', `Trong túi có ${bag.essence} Tinh Túy Ngọc.`, [
        {
          id: `potion:${potion}`,
          title: 'Bình Huyết Ngọc',
          text: `Giá ${potion} Tinh Túy.`,
          barred: poor(potion),
        },
        ...(gem
          ? [
              {
                ...this.gemOption(gem, `buy:${gem.id}:${stone}`),
                text: `${gemText(gem)} Giá ${stone} Tinh Túy.`,
                barred: poor(stone),
              },
            ]
          : []),
        { id: 'leave', title: 'Để lần khác', text: 'Giữ lại Tinh Túy.' },
      ]);
    } else if (door.kind === 'mystery') {
      const which = Math.floor(this.rng() * 3);
      const no: CaveOption = { id: 'leave', title: 'Bỏ đi', text: 'Không được gì, không mất gì.' };
      if (which === 0)
        this.put('mystery', 'Thợ Mỏ Mắc Kẹt', 'Có tiếng gọi sau đống đá sập.', [
          { id: 'dig', title: 'Đào cứu', text: `Mất 15 máu. Người thợ tặng ${region * 3} Tinh Túy.` },
          no,
        ]);
      else if (which === 1)
        this.put('mystery', 'Bàn Thờ Đòi Máu', 'Mặt đá khắc sáu dấu ngọc còn ấm.', [
          { id: 'bleed', title: 'Nhỏ máu lên đá', text: 'Mất 30% máu đang có. Được chọn ngọc bậc 2.' },
          no,
        ]);
      else
        this.put('mystery', 'Chiếc Rương Cựa Quậy', 'Nắp rương khẽ động đậy.', [
          {
            id: 'open',
            title: 'Mở ra',
            text: `Sáu phần được ${region * 4} Tinh Túy và một bình máu, bốn phần bị cắn mất 25 máu.`,
          },
          no,
        ]);
    }
  }

  /** A gem that has been won and only waits to be set in. */
  get owed(): boolean {
    return this.offer?.kind === 'gem' || this.offer?.kind === 'swap';
  }
  /** The others go on before somebody has chosen: the first gem is theirs, or its essence where there is no room. */
  takeFirst(weapon: CaveWeapon | ArmInHand): string | null {
    let text: string | null = null;
    while (this.owed) {
      const { id, kind, options } = this.offer!;
      text = this.choose(id, kind === 'swap' ? 'melt' : options[0]!.id, weapon)?.text ?? null;
    }
    this.offer = null;
    return text;
  }

  /** Carries out a choice. Null when there is no such thing to choose. */
  choose(offerId: string, optionId: string, weapon: CaveWeapon | ArmInHand): Outcome | null {
    const offer = this.offer;
    const option = offer?.options.find((o) => o.id === optionId);
    if (!offer || offer.id !== offerId || !option || option.barred) return null;
    const s = this.state;
    const [word, id, price] = optionId.split(':') as [string, GemId | undefined, string | undefined];
    this.offer = null;
    const setIn = (gem: CaveGem): Outcome => {
      const next = setGem(s.gems, gem);
      if (next) {
        s.gems = next;
        const def = gemDef(gem.id);
        return { text: `${def.name} · Hệ ${GEM_ELEMENTS[def.element].name}` };
      }
      this.put('swap', `Khảm ${gemDef(gem.id).name}`, `${gemText(gem)} Đã đủ năm ô, chọn viên phải bỏ.`, [
        ...s.gems.map((g) => ({
          ...this.gemOption(g, `out:${g.id}:${gem.id}/${gem.level}`),
          title: `Bỏ ${gemDef(g.id).name}`,
        })),
        { id: 'melt', title: 'Bỏ viên mới', text: `Tan thành ${roomEssence(s.region)} Tinh Túy.` },
      ]);
      return { text: 'Chọn viên ngọc phải bỏ' };
    };
    switch (word) {
      case 'gem':
        return setIn(option.gem!);
      case 'out': {
        const [next, level] = price!.split('/') as [GemId, string];
        s.gems = setGem(s.gems, { id: next, level: Number(level) as CaveGem['level'] }, id) ?? s.gems;
        return { text: `Đã khảm ${gemDef(next).name}` };
      }
      case 'reroll': {
        s.rerolls = (s.rerolls ?? 0) - 1;
        const { weapon: arm, count, level } = this.lastRoll ?? { weapon, count: 3, level: 1 as const };
        this.offerGems(arm, count, level);
        return { text: 'Những viên khác hiện ra' };
      }
      case 'melt':
        return { text: `+${this.addEssence(roomEssence(s.region))} Tinh Túy Ngọc` };
      case 'drink':
        return { heal: 0.4, text: 'Nước suối mát lành' };
      case 'raise':
        s.gems = setGem(s.gems, option.gem!)!;
        return { text: `${gemDef(option.gem!.id).name} lên bậc ${option.gem!.level}` };
      case 'potion':
        s.bag.essence -= Number(id);
        return { potion: true, text: '+1 Bình Huyết Ngọc' };
      case 'buy':
        s.bag.essence -= Number(price);
        this.stall = null;
        return setIn(option.gem!);
      case 'dig':
        return { hurt: 15, saved: true, text: `+${this.addEssence(s.region * 3)} Tinh Túy Ngọc` };
      case 'bleed': {
        this.offerGems(weapon, 3, 2);
        return { hurt: Math.floor(s.hp * 0.3), text: 'Mặt đá sáng lên' };
      }
      case 'open':
        return this.rng() < 0.6
          ? { potion: true, text: `+${this.addEssence(s.region * 4)} Tinh Túy Ngọc` }
          : { hurt: 25, text: 'Nó cắn!' };
      case 'home':
      case 'send':
      case 'carry':
        return { lift: word, text: option.title };
      default:
        return { text: 'Đi tiếp thôi' };
    }
  }

  toJSON(): JourneyState {
    return copy(this.state);
  }
}

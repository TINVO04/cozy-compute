import { MapSchema, Schema, type } from '@colyseus/schema';

export class PlayerState extends Schema {
  @type('string') userId = '';
  @type('string') name = '';
  @type('string') title = '';
  @type('string') status = '';
  @type('string') appearance = '{}';
  @type('float32') x = 0;
  @type('float32') y = 0;
  @type('int8') dir = 0; // 0 down, 1 left, 2 right, 3 up
  @type('boolean') moving = false;
  @type('string') vehicle = '';
  @type('uint32') seq = 0;
  @type('uint32') inputElapsedMs = 0;
  @type('uint16') speed = 150;
  @type('string') emote = '';
  @type('number') emoteAt = 0;
  /** Seated posture toggled with Ctrl; cleared server-side the moment the player moves. */
  @type('boolean') sitting = false;
  /** Sitting on furniture rather than on the ground. */
  @type('boolean') chair = false;
  /** Weapon or fists up. */
  @type('boolean') stance = false;
  /** Latest one-shot move, and a counter so the same move twice in a row still shows twice. */
  @type('string') act = '';
  @type('uint8') actSeq = 0;
  /** The string of a bow: 0 at rest, 1 held back, 2 let go; and how strong that shot is, 0 to 100. */
  @type('uint8') draw = 0;
  @type('uint8') charge = 0;
  /**
   * Task 36 — soiled pants ("ra quần"). Stays true until a bath, and cuts the authoritative ground
   * speed to 70% so a client can never fake the debuff away.
   */
  @type('boolean') soiled = false;
  /** One of `BELLY`: about to go off, or reeking and at half speed afterwards. */
  @type('uint8') belly = 0;
  @type('boolean') connected = true;
  @type('boolean') inEvent = false;
  @type('boolean') isDrivingTractor = false;
  @type('uint8') tractorTier = 0;
  @type('string') tractorMode = 'till';
}

export class DuckState extends Schema {
  @type('float32') x = 0;
  @type('float32') y = 0;
}

export class EventState extends Schema {
  @type('string') id = '';
  @type('string') title = '';
  @type('number') endsAt = 0;
  @type({ map: DuckState }) ducks = new MapSchema<DuckState>();
  @type({ map: 'uint16' }) scores = new MapSchema<number>();
}

export class TownActorState extends Schema {
  @type('string') id = '';
  @type('string') kind = '';
  @type('uint8') variant = 0;
  @type('string') mode = '';
  @type('float32') x = 0;
  @type('float32') y = 0;
  @type('int8') dir = 0;
  @type('boolean') moving = false;
  @type('float32') altitude = 0;
  @type('string') speech = '';
}

export class MythicBossState extends Schema {
  @type('string') eventId = '';
  @type('string') speciesId = '';
  @type('string') speciesName = '';
  @type('string') rarity = '';
  @type('string') title = '';
  @type('uint8') shadowTier = 6;
  @type('number') lengthPx = 340;
  @type('number') widthPx = 102;
  @type('number') swimSpeed = 0.5;
  @type('number') wiggleSpeed = 0.5;
  @type('boolean') hasCrown = true;
  @type('boolean') hasGlow = true;
  @type('boolean') hasDivineHalo = false;
  @type('boolean') hasEternalRings = false;
  @type('float32') x = 0;
  @type('float32') y = 0;
  @type('float32') angle = 0;
  @type('string') mode = 'roaming';
  @type('string') targetSessionId = '';
  @type('string') hookedByName = '';
  @type('uint16') snapCount = 0;
  @type('uint16') exhaustionStacks = 0;
  @type('boolean') weakenOnSnap = true;
  @type('number') endsAt = 0;
}

/** What somebody left on the floor. It lies there for everybody until somebody cleans it. */
export class PileState extends Schema {
  @type('string') userId = '';
  @type('string') name = '';
  @type('float32') x = 0;
  @type('float32') y = 0;
  @type('number') at = 0;
}

export class RoomState extends Schema {
  @type({ map: TownActorState }) townActors = new MapSchema<TownActorState>();
  @type('number') serverTime = 0;
  @type('number') simulationTime = 0;
  @type('string') kind = 'town';
  @type('string') label = '';
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
  @type(EventState) event: EventState | undefined;
  @type(MythicBossState) mythicBoss: MythicBossState | undefined;
  @type({ map: PileState }) piles = new MapSchema<PileState>();
}

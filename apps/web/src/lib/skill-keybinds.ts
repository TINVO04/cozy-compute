import { MARTIAL_SKILLS, type MartialSkillId } from '@cozy/game-data';
import { localStore, STORAGE_KEYS } from './storage';

export type SkillKeybindMap = Record<MartialSkillId, string>;
export type SkillKeybindPreset = 'default' | 'qwerasd' | 'custom';
export type WasdKey = 'W' | 'A' | 'S' | 'D';

export const DEFAULT_SKILL_KEYBINDS: SkillKeybindMap = {
  slash: '1',
  wave: '2',
  spin: '3',
  guard: '4',
  bolt: '5',
  rain: '6',
  step: '7',
  heal: '8',
};

export const QWERASD_SKILL_KEYBINDS: SkillKeybindMap = {
  slash: 'Q',
  wave: 'W',
  spin: 'E',
  guard: 'R',
  bolt: 'A',
  rain: 'S',
  step: 'D',
  heal: 'F',
};

const MOVE_WASD_KEYS: readonly WasdKey[] = ['W', 'A', 'S', 'D'];
const SKILL_IDS: readonly MartialSkillId[] = MARTIAL_SKILLS.map((s) => s.id);

/**
 * Normalizes a DOM `KeyboardEvent` (`key` + optional `code`) into a single uppercase
 * alphanumeric shortcut key (`A`–`Z`, `0`–`9`), or returns `null` for unsupported/modifier keys.
 */
export function normalizeSkillKeyInput(eventKey?: string, eventCode?: string): string | null {
  if (typeof eventKey === 'string' && /^[A-Za-z0-9]$/.test(eventKey)) {
    return eventKey.toUpperCase();
  }
  if (typeof eventCode === 'string') {
    const keyMatch = /^Key([A-Za-z])$/.exec(eventCode);
    if (keyMatch) return keyMatch[1]!.toUpperCase();
    const digitMatch = /^Digit([0-9])$/.exec(eventCode);
    if (digitMatch) return digitMatch[1]!;
  }
  return null;
}

/**
 * Rebinds `skillId` to `rawKey`. If another skill already uses that key,
 * swaps the two bindings so every skill keeps a unique key.
 */
export function rebindSkillKey(
  binds: SkillKeybindMap,
  skillId: MartialSkillId,
  rawKey: string,
): SkillKeybindMap {
  const normalized = normalizeSkillKeyInput(rawKey);
  if (!normalized) return binds;
  const previous = binds[skillId];
  if (previous === normalized) return binds;

  const next: SkillKeybindMap = { ...binds };
  for (const id of SKILL_IDS) {
    if (id !== skillId && next[id] === normalized) {
      next[id] = previous;
    }
  }
  next[skillId] = normalized;
  return next;
}

export function sanitizeSkillKeybinds(raw: unknown): SkillKeybindMap {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SKILL_KEYBINDS };
  const record = raw as Record<string, unknown>;
  const result: SkillKeybindMap = { ...DEFAULT_SKILL_KEYBINDS };
  const used = new Set<string>();

  // First pass: apply valid unique bindings from saved data
  for (const id of SKILL_IDS) {
    const candidate = typeof record[id] === 'string' ? normalizeSkillKeyInput(record[id] as string) : null;
    if (candidate && !used.has(candidate)) {
      result[id] = candidate;
      used.add(candidate);
    } else {
      result[id] = '';
    }
  }

  // Second pass: fill any missing/conflicting slots using defaults or fallback pool
  const fallbackPool = ['1', '2', '3', '4', '5', '6', '7', '8', 'Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F'];
  for (const id of SKILL_IDS) {
    if (result[id]) continue;
    const def = DEFAULT_SKILL_KEYBINDS[id];
    if (!used.has(def)) {
      result[id] = def;
      used.add(def);
      continue;
    }
    const free = fallbackPool.find((k) => !used.has(k)) ?? def;
    result[id] = free;
    used.add(free);
  }

  return result;
}

export function loadSkillKeybinds(): SkillKeybindMap {
  const raw = localStore.get(STORAGE_KEYS.SKILL_KEYBINDS);
  if (!raw) return { ...DEFAULT_SKILL_KEYBINDS };
  try {
    return sanitizeSkillKeybinds(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SKILL_KEYBINDS };
  }
}

export function saveSkillKeybinds(binds: SkillKeybindMap): void {
  localStore.set(STORAGE_KEYS.SKILL_KEYBINDS, JSON.stringify(binds));
}

export function detectSkillPreset(binds: SkillKeybindMap): SkillKeybindPreset {
  if (SKILL_IDS.every((id) => binds[id] === DEFAULT_SKILL_KEYBINDS[id])) return 'default';
  if (SKILL_IDS.every((id) => binds[id] === QWERASD_SKILL_KEYBINDS[id])) return 'qwerasd';
  return 'custom';
}

export function getActiveSkillCount(roomKind: string, caveFloor = 0): number {
  if (roomKind === 'martial') return MARTIAL_SKILLS.length;
  if (roomKind === 'cave' && caveFloor > 0) return MARTIAL_SKILLS.length;
  return 0;
}

export function findSkillByKeyboardEvent(
  event: { key?: string; code?: string },
  binds: SkillKeybindMap,
  limit: number = MARTIAL_SKILLS.length,
) {
  const key = normalizeSkillKeyInput(event.key, event.code);
  if (!key) return undefined;
  const activeSkills = MARTIAL_SKILLS.slice(0, limit);
  return activeSkills.find((s) => binds[s.id] === key);
}

const EMPTY_WASD_SET: ReadonlySet<WasdKey> = new Set();
let cachedSuppressedBinds: SkillKeybindMap | null = null;
let cachedSuppressedRoom = '';
let cachedSuppressedFloor = -1;
let cachedSuppressedSet: ReadonlySet<WasdKey> = EMPTY_WASD_SET;

/**
 * Returns the subset of `W/A/S/D` keys currently bound to active skills in the active combat
 * room (`martial` or `cave` floor > 0) so pressing them casts skills without moving or
 * cancelling right-click navigation. Arrow keys always remain active for movement.
 * Cached by reference so 60 FPS `WorldScene.update()` allocates 0 Sets/frame!
 */
export function getSuppressedMoveKeys(
  binds: SkillKeybindMap,
  roomKind: string,
  caveFloor = 0,
): ReadonlySet<WasdKey> {
  const count = getActiveSkillCount(roomKind, caveFloor);
  if (count === 0) return EMPTY_WASD_SET;
  if (
    binds === cachedSuppressedBinds &&
    roomKind === cachedSuppressedRoom &&
    caveFloor === cachedSuppressedFloor
  ) {
    return cachedSuppressedSet;
  }
  const suppressed = new Set<WasdKey>();
  for (let i = 0; i < count; i++) {
    const key = binds[MARTIAL_SKILLS[i]!.id];
    if (MOVE_WASD_KEYS.includes(key as WasdKey)) {
      suppressed.add(key as WasdKey);
    }
  }
  cachedSuppressedBinds = binds;
  cachedSuppressedRoom = roomKind;
  cachedSuppressedFloor = caveFloor;
  cachedSuppressedSet = suppressed;
  return suppressed;
}

export function isKeyBoundToActiveSkill(
  eventKey: string | undefined,
  binds: SkillKeybindMap,
  roomKind: string,
  caveFloor = 0,
  eventCode?: string,
): boolean {
  const count = getActiveSkillCount(roomKind, caveFloor);
  if (count === 0) return false;
  return Boolean(findSkillByKeyboardEvent({ key: eventKey, code: eventCode }, binds, count));
}

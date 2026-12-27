import { ART_SLOTS, FIRST_SET } from '@cozy/game-data';
import { localStore, STORAGE_KEYS } from './storage';

/** The keys of the four techniques somebody takes along, by the place each has. */
export type SkillKeys = readonly string[];
export type SkillKeybindPreset = 'default' | 'qwer' | 'custom';
export type WasdKey = 'W' | 'A' | 'S' | 'D';

export const DEFAULT_SKILL_KEYS: SkillKeys = ['1', '2', '3', '4'];
/** For whoever walks with the right mouse button. */
export const QWER_SKILL_KEYS: SkillKeys = ['Q', 'W', 'E', 'R'];
export const SKILL_KEY_PRESETS = { default: DEFAULT_SKILL_KEYS, qwer: QWER_SKILL_KEYS } as const;

const MOVE_WASD_KEYS: readonly WasdKey[] = ['W', 'A', 'S', 'D'];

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

/** Gives a place another key. A place that had it before gets the old one instead. */
export function rebindSkillKey(keys: SkillKeys, slot: number, rawKey: string): SkillKeys {
  const key = normalizeSkillKeyInput(rawKey);
  const before = keys[slot];
  if (!key || before === undefined || before === key) return keys;
  return keys.map((k, i) => (i === slot ? key : k === key ? before : k));
}

export function sanitizeSkillKeys(raw: unknown): SkillKeys {
  if (Array.isArray(raw)) {
    const keys = raw.map((k) => (typeof k === 'string' ? normalizeSkillKeyInput(k) : null));
    if (keys.length === ART_SLOTS && keys.every(Boolean) && new Set(keys).size === ART_SLOTS)
      return keys as string[];
  } else if (raw && typeof raw === 'object') {
    // From the time when all eight had a key of their own: whoever had them under the left hand keeps them there, and
    // whoever chose keys for the four that come first keeps those.
    const old = raw as Record<string, unknown>;
    if (old.slash === 'Q') return QWER_SKILL_KEYS;
    return sanitizeSkillKeys(FIRST_SET.map((id) => old[id]));
  }
  return DEFAULT_SKILL_KEYS;
}

export function loadSkillKeys(): SkillKeys {
  const raw = localStore.get(STORAGE_KEYS.SKILL_KEYBINDS);
  if (!raw) return DEFAULT_SKILL_KEYS;
  try {
    return sanitizeSkillKeys(JSON.parse(raw));
  } catch {
    return DEFAULT_SKILL_KEYS;
  }
}

export function saveSkillKeys(keys: SkillKeys): void {
  localStore.set(STORAGE_KEYS.SKILL_KEYBINDS, JSON.stringify(keys));
}

export function detectSkillPreset(keys: SkillKeys): SkillKeybindPreset {
  const same = (other: SkillKeys) => other.every((k, i) => k === keys[i]);
  return same(DEFAULT_SKILL_KEYS) ? 'default' : same(QWER_SKILL_KEYS) ? 'qwer' : 'custom';
}

/** Whether techniques can be used in this room at all. */
const inUse = (roomKind: string, caveFloor: number) =>
  roomKind === 'martial' || (roomKind === 'cave' && caveFloor > 0);

/** Which of the four places a key stands for, or -1. */
export function skillSlotOf(event: { key?: string; code?: string }, keys: SkillKeys): number {
  const key = normalizeSkillKeyInput(event.key, event.code);
  return key ? keys.indexOf(key) : -1;
}

const EMPTY_WASD_SET: ReadonlySet<WasdKey> = new Set();
let cached: { keys: SkillKeys; slots: number; set: ReadonlySet<WasdKey> } = {
  keys: DEFAULT_SKILL_KEYS,
  slots: ART_SLOTS,
  set: EMPTY_WASD_SET,
};

/**
 * Those of `W/A/S/D` that are taken by techniques where one can fight, so pressing them does not walk or break off the
 * walk to where the right mouse button pointed. The arrow keys always walk. Asked for on every frame, so remembered.
 */
export function getSuppressedMoveKeys(
  keys: SkillKeys,
  roomKind: string,
  caveFloor = 0,
  /** So many of the places hold a technique. */
  slots: number = ART_SLOTS,
): ReadonlySet<WasdKey> {
  if (!inUse(roomKind, caveFloor)) return EMPTY_WASD_SET;
  if (cached.keys !== keys || cached.slots !== slots) {
    const used = keys.slice(0, slots);
    cached = { keys, slots, set: new Set(MOVE_WASD_KEYS.filter((k) => used.includes(k))) };
  }
  return cached.set;
}

export function isKeyBoundToActiveSkill(
  eventKey: string | undefined,
  keys: SkillKeys,
  roomKind: string,
  caveFloor = 0,
  eventCode?: string,
  slots: number = ART_SLOTS,
): boolean {
  const slot = skillSlotOf({ key: eventKey, code: eventCode }, keys);
  return inUse(roomKind, caveFloor) && slot >= 0 && slot < slots;
}

import { DEFAULT_APPEARANCE, type Appearance, isSoul, sanitizePerson } from '@cozy/game-data';

const COMBINING_MARK_RE = /\p{M}/u;

function isControlOrObfuscationCodePoint(cp: number): boolean {
  if (cp <= 0x08 || cp === 0x0b || cp === 0x0c || (cp >= 0x0e && cp <= 0x1f)) return true;
  if (cp >= 0x7f && cp <= 0x9f) return true;
  if (cp === 0x00ad || cp === 0x034f || cp === 0x061c || cp === 0x180e || cp === 0xfeff) return true;
  if (cp >= 0x200b && cp <= 0x200f) return true;
  if (cp >= 0x202a && cp <= 0x202e) return true;
  if (cp >= 0x2060 && cp <= 0x2069) return true;
  return false;
}

function stripDisallowedChars(input: string): string {
  let out = '';
  for (const ch of input) {
    const cp = ch.codePointAt(0);
    if (cp !== undefined && !isControlOrObfuscationCodePoint(cp)) {
      out += ch;
    }
  }
  return out;
}

/**
 * Limits consecutive combining diacritical marks to at most 2 per base character.
 * Preserves legitimate Vietnamese diacritics (including decomposed NFC/NFD pairs)
 * while neutralizing Zalgo vertical text overflow attacks in DOM and Phaser Canvas.
 */
function clampCombiningMarks(input: string, maxPerBase = 2): string {
  let out = '';
  let markRun = 0;
  for (const ch of input) {
    if (COMBINING_MARK_RE.test(ch)) {
      if (markRun < maxPerBase) {
        out += ch;
        markRun++;
      }
    } else {
      out += ch;
      markRun = 0;
    }
  }
  return out;
}

export interface SanitizeTextOptions {
  maxLen?: number;
  allowNewlines?: boolean;
  maxCombiningMarks?: number;
}

/**
 * Defense-in-depth display text sanitizer for user-generated content (chat, names, status,
 * guestbook, party messages, reports). Keeps Vietnamese UTF-8 intact while stripping
 * control characters, BiDi spoofing overrides, invisible zero-width characters, and Zalgo.
 */
export function sanitizeDisplayText(raw: unknown, opts: SanitizeTextOptions = {}): string {
  if (typeof raw !== 'string') return '';
  const { maxLen, allowNewlines = false, maxCombiningMarks = 2 } = opts;
  let cleaned = stripDisallowedChars(raw.normalize('NFC'));
  if (!allowNewlines) {
    cleaned = cleaned.replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ');
  } else {
    cleaned = cleaned.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n');
  }
  cleaned = clampCombiningMarks(cleaned, maxCombiningMarks).trim();
  if (maxLen && maxLen > 0 && cleaned.length > maxLen) {
    cleaned = cleaned.slice(0, maxLen);
  }
  return cleaned;
}

/** Single-line text sanitizer specifically for Phaser Canvas text textures. */
export function sanitizeCanvasText(raw: unknown, maxLen = 140): string {
  return sanitizeDisplayText(raw, { maxLen, allowNewlines: false, maxCombiningMarks: 2 });
}

/** Sanitizes filenames used in programmatic Blob downloads to prevent path/control injection. */
export function sanitizeDownloadFilename(raw: unknown, fallback = 'map'): string {
  const str = typeof raw === 'string' ? raw : '';
  const safe = str
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return safe || fallback;
}

/** Validates external URLs strictly against http(s) schemes (rejects javascript:, data:, vbscript:). */
export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const HAIR_STYLE_SET = new Set(['short', 'long', 'bun', 'spiky', 'bald']);

const safeStringOrNull = (v: unknown, max = 64): string | null =>
  typeof v === 'string' && v.length > 0 && v.length <= max ? sanitizeCanvasText(v, max) : null;

const safeNumber = (v: unknown, fallback: number, min: number, max: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.floor(v))) : fallback;

/**
 * Safely parses a JSON Appearance payload using an explicit field allowlist
 * so untrusted server/network payloads cannot pollute prototypes or inject malformed fields.
 */
export function parseSafeAppearance(raw: string): Appearance {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...DEFAULT_APPEARANCE };
    }
    const obj = parsed as Record<string, unknown>;
    const has = (k: string) => Object.prototype.hasOwnProperty.call(obj, k);

    const appearance: Appearance = {
      skin: has('skin') ? safeNumber(obj.skin, DEFAULT_APPEARANCE.skin, 0, 20) : DEFAULT_APPEARANCE.skin,
      hairStyle:
        has('hairStyle') && typeof obj.hairStyle === 'string' && HAIR_STYLE_SET.has(obj.hairStyle)
          ? (obj.hairStyle as Appearance['hairStyle'])
          : DEFAULT_APPEARANCE.hairStyle,
      hairColor: has('hairColor')
        ? safeNumber(obj.hairColor, DEFAULT_APPEARANCE.hairColor, 0, 32)
        : DEFAULT_APPEARANCE.hairColor,
      baseTop: has('baseTop')
        ? safeNumber(obj.baseTop, DEFAULT_APPEARANCE.baseTop, 0, 32)
        : DEFAULT_APPEARANCE.baseTop,
      hat: has('hat') ? safeStringOrNull(obj.hat) : DEFAULT_APPEARANCE.hat,
      top: has('top') ? safeStringOrNull(obj.top) : DEFAULT_APPEARANCE.top,
      face: has('face') ? safeStringOrNull(obj.face) : DEFAULT_APPEARANCE.face,
      back: has('back') ? safeStringOrNull(obj.back) : DEFAULT_APPEARANCE.back,
      extras: Array.isArray(obj.extras)
        ? obj.extras.slice(0, 12).flatMap((v) => safeStringOrNull(v) || [])
        : [],
      rod: has('rod') ? safeStringOrNull(obj.rod) : DEFAULT_APPEARANCE.rod,
      sword: has('sword') ? safeStringOrNull(obj.sword) : DEFAULT_APPEARANCE.sword,
      boat: has('boat') ? safeStringOrNull(obj.boat) : DEFAULT_APPEARANCE.boat,
      vehicle: has('vehicle') ? safeStringOrNull(obj.vehicle) : DEFAULT_APPEARANCE.vehicle,
      person: sanitizePerson(obj.person),
      ...(isSoul(obj.soul) ? { soul: obj.soul } : {}),
    };

    if (has('isFishing') && typeof obj.isFishing === 'boolean') {
      appearance.isFishing = obj.isFishing;
    }

    if (has('heldFish') && obj.heldFish && typeof obj.heldFish === 'object' && !Array.isArray(obj.heldFish)) {
      const hf = obj.heldFish as Record<string, unknown>;
      const speciesId = safeStringOrNull(hf.speciesId, 64);
      const sizeCm = typeof hf.sizeCm === 'number' && Number.isFinite(hf.sizeCm) ? hf.sizeCm : 0;
      if (speciesId && sizeCm > 0 && sizeCm <= 5000) {
        appearance.heldFish = { speciesId, sizeCm };
      }
    } else if (has('heldFish') && obj.heldFish === null) {
      appearance.heldFish = null;
    }

    return appearance;
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

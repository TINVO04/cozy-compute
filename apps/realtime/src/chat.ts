const BLOCKED = ['nigger', 'faggot', 'retard', 'kys'];

// Strips C0/C1 controls, DEL, BiDi overrides/embeddings/isolates, zero-width & invisible format chars,
// and Unicode line/paragraph separators while keeping full Vietnamese letters & punctuation intact.
const STRIP_DANGEROUS_RE =
  // eslint-disable-next-line no-control-regex
  /(?:[\u0000-\u001F\u007F-\u009F\u00AD\u061C\u200B\u200C\u200E\u200F\u2028-\u202E\u2060-\u2069\uFEFF]|\u034F|\u200D)/gu;

const COMBINING_MARK_RE = /\p{Mn}|\p{Me}/u;

/**
 * Sanitizes chat messages and public labels (e.g. billiards table names):
 * - Bounds raw input before NFC normalization to prevent CPU spikes
 * - Strips C0/C1 control chars, BiDi overrides, zero-width invisibles, and line separators
 * - Neutralizes Zalgo combining-mark floods (max 2 consecutive combining marks) while preserving Vietnamese
 * - Collapses whitespace, caps length, and masks blocked slurs without zero-width evasion
 */
export function cleanChat(input: string, maxLength = 140): string {
  if (typeof input !== 'string') return '';
  const bounded = input.slice(0, Math.max(512, maxLength * 4)).normalize('NFC');
  const stripped = bounded.replace(STRIP_DANGEROUS_RE, '');

  // Limit consecutive combining marks to <= 2 (Vietnamese NFC uses 0; even decomposed uses <= 2).
  let combiningRun = 0;
  let safe = '';
  for (const ch of stripped) {
    if (COMBINING_MARK_RE.test(ch)) {
      combiningRun++;
      if (combiningRun > 2) continue;
    } else {
      combiningRun = 0;
    }
    safe += ch;
  }

  let text = safe.replace(/\s+/g, ' ').trim().slice(0, maxLength);
  for (const word of BLOCKED) {
    // Word-boundary masking prevents false positives like "skys" while still masking "kys".
    text = text.replace(new RegExp(`\\b${word}\\b`, 'gi'), (m) => '*'.repeat(m.length));
  }
  return text;
}

/** Normalized fingerprint for anti-spam duplicate detection. */
export function normalizeForDuplicateCheck(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s.,!?~`'"_-]+/g, '')
    .slice(0, 140);
}

export const EMOTES = ['wave', 'laugh', 'heart', 'shock', 'dance', 'sleep', 'angry', 'thumbs'] as const;
export type Emote = (typeof EMOTES)[number];

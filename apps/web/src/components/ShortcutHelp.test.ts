import { describe, expect, it } from 'vitest';
import { shortcutsFor } from './ShortcutHelp';

const keys = (room: string) => shortcutsFor(room).flatMap(([, rows]) => rows.flatMap(([names]) => names));

describe('shortcut list', () => {
  it('names only keys that do something in that room', () => {
    expect(keys('town')).toEqual(expect.arrayContaining(['V', 'J', 'K', 'X', 'Space', 'Ctrl']));
    expect(keys('ocean')).toContain('Space');
    for (const key of ['V', 'J', 'Ctrl']) expect(keys('ocean')).not.toContain(key);
    expect(keys('apartment')).not.toContain('V');
    expect(keys('farm')).toEqual(expect.arrayContaining(['V', 'T', 'M', '9']));
  });

  it('never lists the same action twice', () => {
    for (const room of ['town', 'ocean', 'farm', 'cave', 'apartment']) {
      const does = shortcutsFor(room).flatMap(([, rows]) => rows.map(([, what]) => what));
      expect(new Set(does).size).toBe(does.length);
    }
  });
});

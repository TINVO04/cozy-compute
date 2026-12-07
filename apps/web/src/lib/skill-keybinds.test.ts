import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SKILL_KEYBINDS,
  QWERASD_SKILL_KEYBINDS,
  detectSkillPreset,
  findSkillByKeyboardEvent,
  getSuppressedMoveKeys,
  isKeyBoundToActiveSkill,
  normalizeSkillKeyInput,
  rebindSkillKey,
  sanitizeSkillKeybinds,
} from './skill-keybinds';

describe('skill-keybinds', () => {
  it('normalizes alphanumeric keys and falls back to physical Key/Digit codes', () => {
    expect(normalizeSkillKeyInput('q')).toBe('Q');
    expect(normalizeSkillKeyInput('R')).toBe('R');
    expect(normalizeSkillKeyInput('5')).toBe('5');
    expect(normalizeSkillKeyInput('Unidentified', 'KeyW')).toBe('W');
    expect(normalizeSkillKeyInput('!', 'Digit1')).toBe('1');
    expect(normalizeSkillKeyInput('Escape', 'Escape')).toBeNull();
    expect(normalizeSkillKeyInput(' ', 'Space')).toBeNull();
    expect(normalizeSkillKeyInput('Shift', 'ShiftLeft')).toBeNull();
  });

  it('swaps existing key when rebinding to avoid duplicate bindings', () => {
    const swapped = rebindSkillKey(DEFAULT_SKILL_KEYBINDS, 'slash', '3');
    expect(swapped.slash).toBe('3');
    expect(swapped.spin).toBe('1');

    const toQ = rebindSkillKey(DEFAULT_SKILL_KEYBINDS, 'slash', 'q');
    expect(toQ.slash).toBe('Q');
    expect(toQ.wave).toBe('2');
  });

  it('detects default, qwerasd, and custom presets', () => {
    expect(detectSkillPreset(DEFAULT_SKILL_KEYBINDS)).toBe('default');
    expect(detectSkillPreset(QWERASD_SKILL_KEYBINDS)).toBe('qwerasd');
    expect(detectSkillPreset(rebindSkillKey(QWERASD_SKILL_KEYBINDS, 'wave', 'Z'))).toBe('custom');
  });

  it('sanitizes corrupt or duplicate saved maps cleanly', () => {
    const clean = sanitizeSkillKeybinds({ slash: 'q', wave: 'q', spin: 'e' });
    const values = Object.values(clean);
    expect(new Set(values).size).toBe(8);
    expect(clean.slash).toBe('Q');
    expect(clean.spin).toBe('E');
  });

  it('matches active skills case-insensitively and enforces room skill count limits', () => {
    expect(findSkillByKeyboardEvent({ key: 'q' }, QWERASD_SKILL_KEYBINDS, 5)?.id).toBe('slash');
    expect(findSkillByKeyboardEvent({ key: 'a' }, QWERASD_SKILL_KEYBINDS, 5)?.id).toBe('bolt');
    // Skills 6..8 (S, D, F) are inactive in Hang Ngọc (limit 5) but active in Võ Đường (limit 8)
    expect(findSkillByKeyboardEvent({ key: 's' }, QWERASD_SKILL_KEYBINDS, 5)).toBeUndefined();
    expect(findSkillByKeyboardEvent({ key: 's' }, QWERASD_SKILL_KEYBINDS, 8)?.id).toBe('rain');
  });

  it('suppresses only W/A/S/D keys bound to active skills in combat rooms', () => {
    expect([...getSuppressedMoveKeys(QWERASD_SKILL_KEYBINDS, 'town', 0)]).toEqual([]);
    expect([...getSuppressedMoveKeys(QWERASD_SKILL_KEYBINDS, 'cave', 0)]).toEqual([]);
    expect([...getSuppressedMoveKeys(QWERASD_SKILL_KEYBINDS, 'cave', 3)].sort()).toEqual([
      'A',
      'D',
      'S',
      'W',
    ]);
    expect([...getSuppressedMoveKeys(QWERASD_SKILL_KEYBINDS, 'martial', 0)].sort()).toEqual([
      'A',
      'D',
      'S',
      'W',
    ]);
    expect(isKeyBoundToActiveSkill('q', QWERASD_SKILL_KEYBINDS, 'cave', 1)).toBe(true);
    expect(isKeyBoundToActiveSkill('s', QWERASD_SKILL_KEYBINDS, 'cave', 1)).toBe(true);
    expect(isKeyBoundToActiveSkill('q', QWERASD_SKILL_KEYBINDS, 'town', 0)).toBe(false);
  });
});

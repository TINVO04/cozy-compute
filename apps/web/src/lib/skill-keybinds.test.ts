import { FIRST_SET } from '@cozy/game-data';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SKILL_KEYS,
  QWER_SKILL_KEYS,
  detectSkillPreset,
  getSuppressedMoveKeys,
  isKeyBoundToActiveSkill,
  normalizeSkillKeyInput,
  rebindSkillKey,
  sanitizeSkillKeys,
  skillSlotOf,
} from './skill-keybinds';

describe('skill-keybinds', () => {
  it('normalizes alphanumeric keys and falls back to physical Key/Digit codes', () => {
    expect(normalizeSkillKeyInput('q')).toBe('Q');
    expect(normalizeSkillKeyInput('5')).toBe('5');
    expect(normalizeSkillKeyInput('Unidentified', 'KeyW')).toBe('W');
    expect(normalizeSkillKeyInput('!', 'Digit1')).toBe('1');
    expect(normalizeSkillKeyInput('Escape', 'Escape')).toBeNull();
    expect(normalizeSkillKeyInput(' ', 'Space')).toBeNull();
    expect(normalizeSkillKeyInput('Shift', 'ShiftLeft')).toBeNull();
  });

  it('gives a place another key and never the same key to two of them', () => {
    expect(rebindSkillKey(DEFAULT_SKILL_KEYS, 0, '3')).toEqual(['3', '2', '1', '4']);
    expect(rebindSkillKey(DEFAULT_SKILL_KEYS, 0, 'q')).toEqual(['Q', '2', '3', '4']);
    expect(rebindSkillKey(DEFAULT_SKILL_KEYS, 0, 'Shift')).toBe(DEFAULT_SKILL_KEYS);
    expect(rebindSkillKey(DEFAULT_SKILL_KEYS, 9, 'q')).toBe(DEFAULT_SKILL_KEYS);
  });

  it('tells the ready made sets from one of their own', () => {
    expect(detectSkillPreset(DEFAULT_SKILL_KEYS)).toBe('default');
    expect(detectSkillPreset(QWER_SKILL_KEYS)).toBe('qwer');
    expect(detectSkillPreset(['Q', 'Z', 'E', 'R'])).toBe('custom');
  });

  it('reads what was saved, also from the time of eight keys, and nothing that makes no sense', () => {
    expect(sanitizeSkillKeys(['z', 'x', 'c', 'v'])).toEqual(['Z', 'X', 'C', 'V']);
    expect(sanitizeSkillKeys(['z', 'z', 'c', 'v'])).toEqual(DEFAULT_SKILL_KEYS);
    expect(sanitizeSkillKeys({ slash: 'Q', wave: 'W', spin: 'E' })).toEqual(QWER_SKILL_KEYS);
    expect(sanitizeSkillKeys({ slash: '1', wave: '2' })).toEqual(DEFAULT_SKILL_KEYS);
    // Keys they chose for the four that come first are kept.
    const own = Object.fromEntries(FIRST_SET.map((id, i) => [id, 'ZXCV'[i]]));
    expect(sanitizeSkillKeys(own)).toEqual(['Z', 'X', 'C', 'V']);
    expect(sanitizeSkillKeys(null)).toEqual(DEFAULT_SKILL_KEYS);
  });

  it('leaves a key alone while its place holds no technique', () => {
    expect([...getSuppressedMoveKeys(QWER_SKILL_KEYS, 'cave', 3, 1)]).toEqual([]);
    expect([...getSuppressedMoveKeys(QWER_SKILL_KEYS, 'cave', 3, 2)]).toEqual(['W']);
    expect(isKeyBoundToActiveSkill('e', QWER_SKILL_KEYS, 'cave', 1, undefined, 2)).toBe(false);
    expect(isKeyBoundToActiveSkill('w', QWER_SKILL_KEYS, 'cave', 1, undefined, 2)).toBe(true);
  });

  it('takes the keys only where there is something to fight', () => {
    expect(skillSlotOf({ key: 'e' }, QWER_SKILL_KEYS)).toBe(2);
    expect(skillSlotOf({ key: '5' }, DEFAULT_SKILL_KEYS)).toBe(-1);
    expect([...getSuppressedMoveKeys(QWER_SKILL_KEYS, 'town')]).toEqual([]);
    expect([...getSuppressedMoveKeys(QWER_SKILL_KEYS, 'cave', 0)]).toEqual([]);
    expect([...getSuppressedMoveKeys(QWER_SKILL_KEYS, 'cave', 3)]).toEqual(['W']);
    expect([...getSuppressedMoveKeys(DEFAULT_SKILL_KEYS, 'martial')]).toEqual([]);
    expect(isKeyBoundToActiveSkill('q', QWER_SKILL_KEYS, 'cave', 1)).toBe(true);
    expect(isKeyBoundToActiveSkill('q', QWER_SKILL_KEYS, 'town', 0)).toBe(false);
  });
});

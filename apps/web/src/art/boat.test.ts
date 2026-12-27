import { existsSync } from 'node:fs';
import { BOATS, boatCastClearancePx } from '@cozy/game-data';
import { expect, it } from 'vitest';
import { boatFrame, boatIcon, boatLamps, boatModel, isPaddled } from './boat';

const IDS = Object.keys(BOATS);

it('has a sheet and a card picture for every boat', () => {
  for (const id of IDS) {
    expect(boatModel(id)).toBe(id);
    expect(boatModel(BOATS[id]!.sprite)).toBe(id);
    expect(existsSync(`public/boats/hulls/${id}.png`)).toBe(true);
    expect(existsSync(`public${boatIcon(id)}`)).toBe(true);
  }
});

it('resolves older names, and gives a basket boat to whoever has none', () => {
  expect(boatModel('boat:sampan:#b47547')).toBe('boat_sampan');
  expect(boatModel(null)).toBe('boat_coracle');
});

it('hangs every picture by the place the passenger stands', () => {
  for (const id of IDS) {
    const { originX, originY } = boatFrame(id);
    expect(originX).toBeCloseTo(0.5, 1);
    expect(originY).toBeGreaterThan(0.4);
    expect(originY).toBeLessThan(0.65);
  }
});

it('puts lamps on both sides of the bow whichever way the boat points', () => {
  for (const dir of [0, 1, 2, 3]) expect(boatLamps('boat_trawler', dir)).toHaveLength(4);
  // Heading left the headlights are on the left, heading right on the right.
  expect(Math.max(...boatLamps('boat_cutter', 1).map((l) => l.x))).toBeLessThan(0);
  expect(Math.min(...boatLamps('boat_cutter', 2).map((l) => l.x))).toBeGreaterThan(0);
  expect(boatLamps('boat_coracle', 0)).toEqual([]);
});

it('knows which boats are paddled and which have a wheel', () => {
  expect(IDS.filter(isPaddled).sort()).toEqual([
    'boat_coracle',
    'boat_noel',
    'boat_old_kayak',
    'boat_old_wood',
    'boat_sampan',
  ]);
});

it.each(['boat_manta', 'boat_luna'])('lights %s in every direction and casts past its bow', (id) => {
  for (const dir of [0, 1, 2, 3]) expect(boatLamps(id, dir).length).toBeGreaterThanOrEqual(3);
  expect(boatCastClearancePx(BOATS[id]!.sprite).minDistPx).toBeGreaterThan(boatFrame(id).w / 2);
});

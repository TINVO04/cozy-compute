import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { HORROR_FLOOR_ELEVATION, type HorrorSnapshot } from '@cozy/game-data';
import { findBestHorrorInteraction } from './interaction';

function makeCamera(floor: 1 | 2 | 3 | 4, x: number, z: number, lookX: number, lookY: number, lookZ: number) {
  const cam = new THREE.PerspectiveCamera(68, 16 / 9, 0.05, 55);
  const fy = HORROR_FLOOR_ELEVATION[floor];
  cam.position.set(x, fy + 1.6, z);
  cam.lookAt(lookX, fy + lookY, lookZ);
  cam.updateMatrixWorld();
  return cam;
}

describe('findBestHorrorInteraction wall & door gaze occlusion', () => {
  it('blocks interactable prompts behind solid architectural walls', () => {
    // Player stands in Floor 3 corridor (0.78, 8.95) looking East straight through solid wall f3_corr_e_s toward clue_phone_ext (2.65, 8.95)
    const cam = makeCamera(3, 0.78, 8.95, 2.65, 0.79, 8.95);
    const prompt = findBestHorrorInteraction(cam, 3, 0.78, 8.95, null);
    expect(prompt).toBeNull();
  });

  it('blocks interactable prompts behind closed room doors while keeping the door prompt itself', () => {
    // Player stands in Floor 3 corridor (0.78, 7.69) looking East at closed door_f3_dev3 (1.25, 7.69)
    const cam = makeCamera(3, 0.78, 7.69, 1.25, 1.15, 7.69);
    const closedDoorSnap = {
      playerState: 'ALIVE',
      player: { hasFlashlight: true, hasTalisman: false, hasCompass: false },
      doors: [{ id: 'door_f3_dev3', open: false, locked: false, bolted: false }],
      collectedIds: [],
      searchedStashIds: [],
      occupiedHideSpotIds: [],
      progress: { breakerOn: false, cursedServersDown: [] },
    } as unknown as HorrorSnapshot;
    const prompt = findBestHorrorInteraction(cam, 3, 0.78, 7.69, closedDoorSnap);
    expect(prompt?.kind).toBe('door');
    expect(prompt?.id).toBe('door_f3_dev3');
  });

  it('targets grounded floor-standing cursed servers at chest height when unobstructed', () => {
    // Player stands in Floor 3 Back Hall (3.8, 3.25) looking North at grounded cursed_server_back (3.8, 0.0, 2.48)
    const cam = makeCamera(3, 3.8, 3.25, 3.8, 0.72, 2.48);
    const prompt = findBestHorrorInteraction(cam, 3, 3.8, 3.25, null);
    expect(prompt?.kind).toBe('interactable');
    expect(prompt?.id).toBe('cursed_server_back');
  });

  it('keeps desk-mounted monitors and lockers interactable despite low furniture colliders', () => {
    // Floor 1 Pantry monitor sits on ban_go_desktop inside low hutch collider (height 1.45 < 2.05)
    const camMon = makeCamera(1, 2.95, 1.25, 2.95, 1.01, 0.56);
    const monPrompt = findBestHorrorInteraction(camMon, 1, 2.95, 1.25, null);
    expect(monPrompt?.id).toBe('monitor_f1_pantry');

    // Floor 3 Gray locker hiding spot (height 1.9 < 2.05)
    const camHide = makeCamera(3, 2.9, 3.35, 2.9, 1.48, 2.55);
    const hidePrompt = findBestHorrorInteraction(camHide, 3, 2.9, 3.35, null);
    expect(hidePrompt?.kind).toBe('hide');
    expect(hidePrompt?.id).toBe('hide_f3_locker_gray');
  });
});

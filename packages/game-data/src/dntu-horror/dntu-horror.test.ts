import { describe, expect, it } from 'vitest';
import {
  DNTU_ACTS,
  DNTU_ALL_FLOOR_IDS,
  DNTU_ALL_ROOM_IDS,
  DNTU_ALL_SCARE_KINDS,
  DNTU_CUTSCENES,
  DNTU_DOOR_LOCKS,
  DNTU_ENDINGS,
  DNTU_ENTITY_PATROLS,
  DNTU_EVIDENCE,
  DNTU_ITEMS,
  DNTU_NOTES,
  DNTU_NPC_DIALOGUES,
  DNTU_NPC_PLACEMENTS,
  DNTU_PHONE_MESSAGES,
  DNTU_QUESTS,
  DNTU_ROOM_NAMES_VI,
  DNTU_ROOM_TO_FLOOR,
  DNTU_SCARE_BY_ID,
  DNTU_SCARE_CATALOG,
  DNTU_WORLD_ANCHORS,
  canClaimDntuEnding,
  computeDntuEndingReward,
  createInitialDntuSaveState,
  getDntuQuest,
  getDntuScaresForFloor,
  validateDntuSaveTransition,
  type DntuCutsceneActorAnim,
  type DntuEntityKind,
  type DntuEvidenceId,
  type DntuFloorId,
  type DntuMinigameId,
  type DntuNpcId,
  type DntuRoomId,
  type DntuScareKind,
} from './index.js';

interface RoomBoundsSpec {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorY: number;
}

const VERIFIED_ROOM_BOUNDS: Record<DntuRoomId, RoomBoundsSpec> = {
  // 13 Outdoor zones (`khuon-vien-dntu`)
  'cong-chinh': { minX: 0.0, maxX: 84.0, minZ: 173.0, maxZ: 203.0, floorY: 0.0 },
  'san-nhac-nuoc': { minX: 14.0, maxX: 82.0, minZ: 117.0, maxZ: 173.0, floorY: 0.0 },
  'khu-do-xe': { minX: 0.0, maxX: 14.0, minZ: 117.0, maxZ: 173.0, floorY: 0.0 },
  'san-tennis': { minX: 84.0, maxX: 135.5, minZ: 154.0, maxZ: 203.0, floorY: 0.0 },
  'ho-boi-paradise': { minX: 98.0, maxX: 135.5, minZ: 112.0, maxZ: 154.0, floorY: 0.0 },
  'dai-lo-trung-tam': { minX: 82.0, maxX: 98.0, minZ: 70.0, maxZ: 154.0, floorY: 0.0 },
  'cong-vien-sang-tao': { minX: 98.0, maxX: 135.5, minZ: 70.0, maxZ: 112.0, floorY: 0.0 },
  'trung-tam-tich-hop-g': { minX: 109.0, maxX: 135.5, minZ: 2.0, maxZ: 70.0, floorY: 0.0 },
  'nha-f-cong-nghe': { minX: 85.0, maxX: 109.0, minZ: 2.0, maxZ: 70.0, floorY: 0.0 },
  'khoi-b-thu-vien-c': { minX: 0.0, maxX: 60.5, minZ: 62.0, maxZ: 117.0, floorY: 0.0 },
  'cong-vien-san-khau': { minX: 60.5, maxX: 83.0, minZ: 62.0, maxZ: 117.0, floorY: 0.0 },
  'khu-the-thao-e': { minX: 43.0, maxX: 85.0, minZ: 2.0, maxZ: 62.0, floorY: 0.0 },
  'ky-tuc-xa': { minX: 0.0, maxX: 43.0, minZ: 2.0, maxZ: 62.0, floorY: 0.0 },
  // `nt-thu-vien-c`
  'sanh-thu-vien': { minX: 1.0, maxX: 21.0, minZ: 18.0, maxZ: 25.0, floorY: 0.0 },
  'khu-doc-sach': { minX: 1.0, maxX: 21.0, minZ: 7.0, maxZ: 18.0, floorY: 0.0 },
  'khu-opac-nhom': { minX: 1.0, maxX: 21.0, minZ: 1.0, maxZ: 7.0, floorY: 0.0 },
  // `nt-khu-g` (T1 Y=0, T2 Y=4.0)
  'sanh-mot-cua': { minX: 1.0, maxX: 13.0, minZ: 1.0, maxZ: 21.0, floorY: 0.0 },
  'phong-gym-fitness': { minX: 15.0, maxX: 25.0, minZ: 1.0, maxZ: 21.0, floorY: 0.0 },
  'phong-tin-hoc-ke-toan': { minX: 1.0, maxX: 13.0, minZ: 1.0, maxZ: 21.0, floorY: 4.0 },
  'hoi-truong-g': { minX: 15.0, maxX: 25.0, minZ: 1.0, maxZ: 21.0, floorY: 4.0 },
  // `nt-nha-f`
  'hanh-lang-innovation': { minX: 8.0, maxX: 14.0, minZ: 1.0, maxZ: 27.0, floorY: 0.0 },
  'phong-vr-lab': { minX: 1.0, maxX: 7.0, minZ: 15.0, maxZ: 27.0, floorY: 0.0 },
  'khu-in-3d-src': { minX: 1.0, maxX: 7.0, minZ: 1.0, maxZ: 13.0, floorY: 0.0 },
  'phong-dien-tu-smc': { minX: 15.0, maxX: 21.0, minZ: 1.0, maxZ: 27.0, floorY: 0.0 },
  // `nt-khu-a`
  'sanh-hieu-bo-a': { minX: 1.0, maxX: 25.0, minZ: 15.5, maxZ: 21.0, floorY: 0.0 },
  'giang-duong-ly-thuyet': { minX: 1.0, maxX: 10.0, minZ: 1.0, maxZ: 14.0, floorY: 0.0 },
  'phong-hop-quoc-te': { minX: 11.5, maxX: 18.0, minZ: 1.0, maxZ: 14.0, floorY: 0.0 },
  'truong-quay-dntu': { minX: 19.0, maxX: 25.0, minZ: 1.0, maxZ: 14.0, floorY: 0.0 },
  // `nt-khoi-b`
  'sanh-khoi-b': { minX: 1.0, maxX: 21.0, minZ: 14.5, maxZ: 21.0, floorY: 0.0 },
  'nha-hang-khach-san': { minX: 1.0, maxX: 13.0, minZ: 1.0, maxZ: 13.0, floorY: 0.0 },
  'buong-phong-5-sao': { minX: 14.0, maxX: 21.0, minZ: 1.0, maxZ: 13.0, floorY: 0.0 },
  // `nt-ktx-d` (T1 Y=0, T2 Y=3.6)
  'canteen-dntu': { minX: 1.0, maxX: 19.0, minZ: 1.0, maxZ: 17.0, floorY: 0.0 },
  'phong-o-ktx': { minX: 1.0, maxX: 19.0, minZ: 1.0, maxZ: 17.0, floorY: 3.6 },
};

function isPointOnFloorValid(
  floorId: DntuFloorId,
  pt: readonly [number, number, number],
  maxHeightAboveFloor = 8.0,
): boolean {
  const [x, y, z] = pt;
  if (floorId === 'khuon-vien-dntu') {
    return x >= 0 && x <= 135.5 && z >= 2.0 && z <= 203.0 && y >= 0 && y <= 32.0;
  }
  const candidateRooms = (Object.keys(VERIFIED_ROOM_BOUNDS) as DntuRoomId[]).filter(
    (r) => DNTU_ROOM_TO_FLOOR[r] === floorId,
  );
  return candidateRooms.some((roomId) => {
    const b = VERIFIED_ROOM_BOUNDS[roomId];
    return (
      x >= b.minX &&
      x <= b.maxX &&
      z >= b.minZ &&
      z <= b.maxZ &&
      y >= b.floorY &&
      y <= b.floorY + maxHeightAboveFloor
    );
  });
}

describe('DNTU Horror Campaign ("Học Kỳ Thứ 13") game-data integrity', () => {
  it('covers 100% of all 33 DNTU campus zones & interior rooms across 7 acts / 18 quests', () => {
    expect(DNTU_ALL_FLOOR_IDS).toHaveLength(7);
    expect(DNTU_ALL_ROOM_IDS).toHaveLength(33);
    expect(DNTU_ACTS).toHaveLength(7);
    expect(DNTU_QUESTS).toHaveLength(18);

    const covered = new Set<string>();
    for (const q of DNTU_QUESTS) {
      covered.add(q.targetRoomId);
      for (const r of q.coveredRooms) covered.add(r);
      expect(DNTU_ROOM_TO_FLOOR[q.targetRoomId]).toBe(q.targetFloorId);
      expect(DNTU_ROOM_NAMES_VI[q.targetRoomId]).toBeTruthy();
    }

    const missingRooms = DNTU_ALL_ROOM_IDS.filter((r) => !covered.has(r));
    expect(missingRooms).toEqual([]);
  });

  it('has a contiguous 18-quest chain with valid nextQuestId links', () => {
    DNTU_QUESTS.forEach((q, idx) => {
      expect(q.order).toBe(idx);
      if (idx < DNTU_QUESTS.length - 1) {
        expect(q.nextQuestId).toBe(DNTU_QUESTS[idx + 1]!.id);
      } else {
        expect(q.nextQuestId).toBeNull();
      }
      if (q.onStartCutscene) {
        expect(DNTU_CUTSCENES[q.onStartCutscene]).toBeDefined();
      }
      if (q.onCompleteCutscene) {
        expect(DNTU_CUTSCENES[q.onCompleteCutscene]).toBeDefined();
      }
      if (q.grantsEvidence) {
        expect(DNTU_EVIDENCE[q.grantsEvidence]).toBeDefined();
      }
      for (const itemId of q.grantsItems ?? []) {
        expect(DNTU_ITEMS[itemId]).toBeDefined();
      }
    });
  });

  it('includes all 12 mini-games, 20 cutscenes, 6 evidence files, 12 notes, 12 SMS alerts, 6 NPCs, and 4 horror entities', () => {
    const minigames = new Set<DntuMinigameId>();
    for (const q of DNTU_QUESTS) {
      if (q.minigameId) minigames.add(q.minigameId);
    }
    expect(minigames.size).toBe(12);

    const anchorMinigames = new Set<DntuMinigameId>();
    for (const a of DNTU_WORLD_ANCHORS) {
      if (a.kind === 'minigame' && a.minigameId) anchorMinigames.add(a.minigameId);
      if (a.noteId) {
        expect(DNTU_NOTES[a.noteId]).toBeDefined();
      }
      expect(DNTU_ROOM_TO_FLOOR[a.roomId]).toBe(a.floorId);
    }
    expect(anchorMinigames.size).toBe(12);

    expect(Object.keys(DNTU_CUTSCENES)).toHaveLength(20);
    expect(Object.keys(DNTU_EVIDENCE)).toHaveLength(6);

    const npcs = new Set<DntuNpcId>(DNTU_NPC_PLACEMENTS.map((p) => p.npcId));
    expect(npcs.size).toBe(6);
    expect(Object.keys(DNTU_NPC_DIALOGUES)).toHaveLength(6);

    const entities = new Set<DntuEntityKind>(DNTU_ENTITY_PATROLS.map((e) => e.entityKind));
    expect(entities.size).toBe(4);
    expect(Object.keys(DNTU_NOTES)).toHaveLength(12);
    expect(DNTU_PHONE_MESSAGES).toHaveLength(12);
    expect(DNTU_DOOR_LOCKS.length).toBeGreaterThanOrEqual(4);
    expect(Object.keys(DNTU_ENDINGS)).toHaveLength(3);
  });

  it('validates all 20 cutscenes for multi-actor 3D choreography, video hooks, and strict interior room bounds', () => {
    const validActorIds = new Set<string>([
      'npc_khanh_linh',
      'npc_thay_khai',
      'npc_bac_hung',
      'npc_tuan_kiet',
      'npc_minh_anh',
      'npc_co_thao',
      'entity_ngoc_vy',
      'entity_red_proctor',
      'entity_vr_hollow',
      'entity_faceless_guest',
    ]);
    const validAnims = new Set<DntuCutsceneActorAnim>([
      'idle',
      'walk',
      'chase',
      'cower',
      'talk',
      'lunge',
      'twitch',
      'float',
    ]);

    expect(DNTU_CUTSCENES.cs09_vr_flashback_2019.videoUrl).toBe('/dntu-horror/video/vr-memory-2019.mp4');
    expect(DNTU_CUTSCENES.cs11_hotel_bell_banquet.videoUrl).toBe('/dntu-horror/video/ritual-altar-2019.mp4');
    expect(DNTU_CUTSCENES.cs14_ktx_dorm_curfew.videoUrl).toBe('/dntu-horror/video/ktx-curfew-cctv.mp4');

    for (const cs of Object.values(DNTU_CUTSCENES)) {
      expect(cs.beats.length).toBeGreaterThanOrEqual(2);
      for (const beat of cs.beats) {
        expect(beat.durationSec).toBeGreaterThan(1.0);
        expect(beat.lineVi.length).toBeGreaterThan(15);
        expect(isPointOnFloorValid(cs.floorId, beat.camPos)).toBe(true);
        expect(isPointOnFloorValid(cs.floorId, beat.camLookAt)).toBe(true);

        if (beat.cameraShake !== undefined) {
          expect(beat.cameraShake).toBeGreaterThanOrEqual(0);
          expect(beat.cameraShake).toBeLessThanOrEqual(1);
        }
        if (beat.handheldSway !== undefined) {
          expect(beat.handheldSway).toBeGreaterThan(0);
        }
        if (beat.fov !== undefined && beat.fovEnd !== undefined) {
          expect(beat.fov).not.toBe(beat.fovEnd);
        }

        expect(beat.actors && beat.actors.length).toBeGreaterThanOrEqual(1);
        for (const actor of beat.actors ?? []) {
          expect(validActorIds.has(actor.actorId)).toBe(true);
          expect(validAnims.has(actor.anim)).toBe(true);
          expect(isPointOnFloorValid(cs.floorId, actor.fromPos, 1.0)).toBe(true);
          expect(isPointOnFloorValid(cs.floorId, actor.toPos, 1.0)).toBe(true);
        }
      }
    }
  });

  it('validates all 28 scripted scares across all 7 floors, 8 scare archetypes, and strict room bounds', () => {
    expect(DNTU_SCARE_CATALOG).toHaveLength(28);
    expect(Object.keys(DNTU_SCARE_BY_ID)).toHaveLength(28);

    const seenIds = new Set<string>();
    const seenFloors = new Set<DntuFloorId>();
    const seenKinds = new Set<DntuScareKind>();
    const seenEntities = new Set<DntuEntityKind>();

    for (const scare of DNTU_SCARE_CATALOG) {
      expect(seenIds.has(scare.id)).toBe(false);
      seenIds.add(scare.id);
      seenFloors.add(scare.floorId);
      seenKinds.add(scare.kind);
      seenEntities.add(scare.entityKind);

      expect(DNTU_ROOM_TO_FLOOR[scare.roomId]).toBe(scare.floorId);
      const bounds = VERIFIED_ROOM_BOUNDS[scare.roomId];
      expect(bounds).toBeDefined();
      expect(scare.x).toBeGreaterThanOrEqual(bounds.minX);
      expect(scare.x).toBeLessThanOrEqual(bounds.maxX);
      expect(scare.z).toBeGreaterThanOrEqual(bounds.minZ);
      expect(scare.z).toBeLessThanOrEqual(bounds.maxZ);
      expect(scare.y).toBe(bounds.floorY);

      expect(scare.triggerRadius).toBeGreaterThanOrEqual(2.0);
      expect(scare.triggerRadius).toBeLessThanOrEqual(5.0);
      expect(scare.whisperVi.length).toBeGreaterThan(15);
      expect(scare.soundId.length).toBeGreaterThan(2);
      expect(scare.minAct).toBeGreaterThanOrEqual(1);
      expect(scare.minAct).toBeLessThanOrEqual(7);
      if (scare.kind === 'ghost_facetime_call') {
        expect(scare.callerLabelVi).toBe('LÊ NGỌC VY (K17-013)');
      }
      if (!scare.once) {
        expect(scare.cooldownSec).toBeGreaterThanOrEqual(30);
      }
    }

    expect(seenFloors.size).toBe(7);
    for (const floorId of DNTU_ALL_FLOOR_IDS) {
      expect(getDntuScaresForFloor(floorId).length).toBeGreaterThanOrEqual(3);
    }
    expect(seenKinds.size).toBe(DNTU_ALL_SCARE_KINDS.length);
    expect(seenEntities.size).toBe(4);
  });

  it('validates save-state progression and blocks anti-cheat quest skips or playtime regression', () => {
    const initial = createInitialDntuSaveState('standard');
    const firstCheck = validateDntuSaveTransition(null, initial);
    expect(firstCheck.ok).toBe(true);

    // Legitimate advance by 1 quest
    const q02 = {
      ...initial,
      questId: 'q02_parking_uv' as const,
      act: 1 as const,
      roomId: 'khu-do-xe' as const,
      inventory: ['item_guard_radio' as const, 'item_uv_lens' as const],
      solvedMinigames: ['mg01_radio_tuner' as const],
      playTimeSec: 185,
    };
    const validStep = validateDntuSaveTransition(initial, q02);
    expect(validStep.ok).toBe(true);
    if (validStep.ok) {
      expect(validStep.sanitized.uvUnlocked).toBe(true);
      expect(validStep.sanitized.visitedRooms).toContain('khu-do-xe');
    }

    // Reject skipping from q01 straight to q18
    const cheatSkip = validateDntuSaveTransition(initial, {
      ...initial,
      questId: 'q18_khu_g_final_hearing',
      act: 7,
      playTimeSec: 200,
    });
    expect(cheatSkip.ok).toBe(false);

    // Reject playtime regression
    const cheatTime = validateDntuSaveTransition(q02, {
      ...q02,
      playTimeSec: 50,
    });
    expect(cheatTime.ok).toBe(false);

    // Reject invalid room ID
    const badRoom = validateDntuSaveTransition(initial, {
      ...initial,
      roomId: 'nonexistent-room' as unknown as typeof initial.roomId,
    });
    expect(badRoom.ok).toBe(false);
  });

  it('enforces ending eligibility and calculates nightmare & no-catch bonuses accurately', () => {
    const base = createInitialDntuSaveState('nightmare');
    expect(canClaimDntuEnding(base, 'burn_ledger').ok).toBe(false);
    expect(canClaimDntuEnding(base, 'proctor_13').ok).toBe(false);
    expect(canClaimDntuEnding(base, 'late_bell').ok).toBe(false);

    const allEvidence: DntuEvidenceId[] = [
      'ev01_opac_deleted_roster',
      'ev02_khu_g_ai_logs',
      'ev03_vr_experiment_consent',
      'ev04_hotel_vip_ledger',
      'ev05_ngoc_vy_diary',
      'ev06_khai_disciplinary_file',
    ];
    const atFinale = {
      ...base,
      act: 7 as const,
      questId: 'q18_khu_g_final_hearing' as const,
      evidenceIds: allEvidence,
      caughtCount: 0,
    };
    expect(getDntuQuest(atFinale.questId).order).toBe(17);
    expect(canClaimDntuEnding(atFinale, 'burn_ledger').ok).toBe(true);
    expect(canClaimDntuEnding(atFinale, 'proctor_13').ok).toBe(true);
    expect(canClaimDntuEnding(atFinale, 'late_bell').ok).toBe(true);

    // Missing 1 evidence blocks True Ending (`burn_ledger`)
    expect(canClaimDntuEnding({ ...atFinale, evidenceIds: allEvidence.slice(0, 5) }, 'burn_ledger').ok).toBe(
      false,
    );

    const firstReward = computeDntuEndingReward('burn_ledger', atFinale, true);
    const repeatReward = computeDntuEndingReward('burn_ledger', atFinale, false);
    expect(firstReward.coinAwarded).toBeGreaterThan(repeatReward.coinAwarded);
    expect(firstReward.fameAwarded).toBeGreaterThan(repeatReward.fameAwarded);
    expect(firstReward.rewardTitle).toContain('Học Kỳ 13');
  });
});

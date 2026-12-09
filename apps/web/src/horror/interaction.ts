import * as THREE from 'three';
import {
  HORROR_CONFIG,
  HORROR_FLOORS,
  HORROR_FLOOR_ELEVATION,
  type HorrorDoorState,
  type HorrorFloor,
  type HorrorSnapshot,
} from '@cozy/game-data';

export interface InteractionPrompt {
  kind: 'interactable' | 'door' | 'hide' | 'unhide' | 'revive';
  id: string;
  keyHint: string;
  label: string;
  secondaryKeyHint?: string;
  secondaryLabel?: string;
  canBolt?: boolean;
}

const TMP_FWD = new THREE.Vector3();
const TMP_DIR = new THREE.Vector3();

/**
 * Finds the best interactive object, door, or hiding spot currently in the player's gaze cone
 * within `HORROR_CONFIG.player.interactRange`, returning a crisp Vietnamese HUD prompt.
 */
export function findBestHorrorInteraction(
  camera: THREE.PerspectiveCamera,
  floor: HorrorFloor,
  playerX: number,
  playerZ: number,
  snapshot: HorrorSnapshot | null,
): InteractionPrompt | null {
  if (
    snapshot?.playerState === 'DOWNED' ||
    snapshot?.playerState === 'CAPTURED' ||
    snapshot?.playerState === 'ESCAPED'
  ) {
    return null;
  }

  if (snapshot?.player.hidingSpotId) {
    return {
      kind: 'unhide',
      id: snapshot.player.hidingSpotId,
      keyHint: 'E',
      label: 'Ra khỏi chỗ trốn',
    };
  }

  // 0. Co-op Highest Priority: Rescue a nearby DOWNED teammate!
  if (snapshot?.teammates?.length) {
    let bestMate: { dist: number; sid: string; name: string } | null = null;
    for (const mate of snapshot.teammates) {
      if (mate.playerState !== 'DOWNED' || mate.floor !== floor) continue;
      const dist = Math.hypot(mate.x - playerX, mate.z - playerZ);
      if (dist <= HORROR_CONFIG.coop.reviveRange && (!bestMate || dist < bestMate.dist)) {
        bestMate = { dist, sid: mate.sessionId, name: mate.displayName };
      }
    }
    if (bestMate) {
      return {
        kind: 'revive',
        id: bestMate.sid,
        keyHint: 'E',
        label:
          snapshot.player.revivingTargetSessionId === bestMate.sid
            ? `Đang cứu ${bestMate.name}...`
            : `Cứu đồng đội — ${bestMate.name}`,
      };
    }
  }

  const layout = HORROR_FLOORS[floor];
  const floorY = HORROR_FLOOR_ELEVATION[floor];
  const collected = new Set(snapshot?.collectedIds ?? []);
  const searched = new Set(snapshot?.searchedStashIds ?? []);
  const doorById = new Map<string, HorrorDoorState>((snapshot?.doors ?? []).map((d) => [d.id, d]));

  TMP_FWD.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
  const maxDist = HORROR_CONFIG.player.interactRange;

  let best: { score: number; prompt: InteractionPrompt } | null = null;

  const consider = (
    tx: number,
    ty: number,
    tz: number,
    prompt: InteractionPrompt,
    extraRange = 0,
    scoreBonus = 0,
  ) => {
    const horizDist = Math.hypot(tx - playerX, tz - playerZ);
    if (horizDist > maxDist + extraRange) return;
    TMP_DIR.set(tx - camera.position.x, ty - camera.position.y, tz - camera.position.z);
    const dist3 = TMP_DIR.length();
    if (dist3 < 1e-4) return;
    const dot = TMP_DIR.divideScalar(dist3).dot(TMP_FWD);
    if (dot < 0.72) return;
    // Higher alignment & closer distance wins
    const score = dot * 3.0 - dist3 * 0.35 + scoreBonus;
    if (!best || score > best.score) {
      best = { score, prompt };
    }
  };

  // 1. Interactables (letters, talisman, wc2 seal altar, neighbor jump, breaker, compass, cursed servers, monitors, stashes, clues, keypad)
  const cursedDown = new Set(snapshot?.progress.cursedServersDown ?? []);
  for (const item of layout.interactables) {
    if (item.kind === 'flashlight' && snapshot?.player.hasFlashlight) continue;
    if (item.kind === 'talisman' && snapshot?.player.hasTalisman) continue;
    if (
      item.kind !== 'flashlight' &&
      item.kind !== 'compass' &&
      item.kind !== 'wc2_seal_altar' &&
      collected.has(item.id)
    ) {
      continue;
    }
    if (item.kind === 'stash' && searched.has(item.id)) continue;
    if (item.kind === 'breaker' && snapshot?.progress.breakerOn) continue;
    if (item.kind === 'cursed_server' && cursedDown.has(item.id)) continue;

    let verb = 'Kiểm tra';
    let bonus = 0;
    if (item.kind === 'flashlight' || item.kind === 'battery' || item.kind === 'badge') verb = 'Nhặt';
    else if (item.kind === 'letter') verb = '📜 Đọc lá thư';
    else if (item.kind === 'talisman') {
      verb = '🧧 Nhặt bí mật';
      bonus = 0.5;
    } else if (item.kind === 'wc2_seal_altar') {
      if (snapshot?.progress.sealDescentActive && snapshot?.player.hasTalisman) {
        verb = '🧧 DÁN BÙA PHONG ẤN';
        bonus = 1.2;
      } else {
        verb = 'Kiểm tra';
      }
    } else if (item.kind === 'compass') verb = snapshot?.player.hasCompass ? 'Xem' : 'Nhặt / Cầm';
    else if (item.kind === 'cursed_server') {
      verb = item.id === 'cursed_server_exec' ? '🖥️ SỬA SERVER & NGẮT ÁM' : '⚡ NGẮT NGUỒN';
    } else if (item.kind === 'breaker') verb = 'Bật';
    else if (item.kind === 'monitor' || item.kind === 'clue_server_log' || item.kind === 'clue_order')
      verb = 'Đọc';
    else if (item.kind === 'stash') verb = 'Lục tìm';
    else if (item.kind === 'phone') verb = snapshot?.progress.phoneRinging ? 'Nhấc máy' : 'Kiểm tra';
    else if (item.kind === 'keypad') verb = 'Nhập mật khẩu';
    else if (item.kind === 'neighbor_jump' || item.kind === 'escape_ladder') {
      verb = '🏃 NHẢY CẦU CỨU';
      bonus = 0.6;
    }

    consider(
      item.x,
      floorY + item.yOffset,
      item.z,
      {
        kind: 'interactable',
        id: item.id,
        keyHint: 'E',
        label: `${verb} — ${item.label}`,
      },
      item.kind === 'wc2_seal_altar' || item.kind === 'neighbor_jump' ? 0.35 : 0,
      bonus,
    );
  }

  // 2. Interactive doors (all room doors operable with [E] and boltable with [Q]!)
  for (const door of layout.doors) {
    const st = doorById.get(door.id);
    const isLocked = st ? st.locked : door.lockKind !== 'none';
    const isOpen = st ? st.open : Boolean(door.startsOpen);
    const isBolted = Boolean(st?.bolted) && !isOpen;
    const action = isLocked
      ? door.lockKind === 'stair_key' && snapshot?.player.hasStairKey
        ? 'Mở khóa bằng Chìa'
        : door.lockKind === 'floor2_keypad' || door.lockKind === 'rooftop_keypad'
          ? 'Nhập mật khẩu lên Tầng 3'
          : door.lockKind === 'rooftop_breakers'
            ? 'Kiểm tra (Ngắt đủ 3 Máy chủ bị ám)'
            : 'Kiểm tra (Đã khóa)'
      : isOpen
        ? 'Đóng'
        : isBolted
          ? 'Mở chốt & Mở'
          : 'Mở';

    const canBolt = !isLocked && Boolean(door.boltable);
    consider(
      door.x,
      floorY + 1.15,
      door.z,
      {
        kind: 'door',
        id: door.id,
        keyHint: 'E',
        label: `${action} — ${door.label}`,
        canBolt,
        secondaryKeyHint: canBolt ? 'Q' : undefined,
        secondaryLabel: canBolt
          ? isBolted
            ? 'Mở chốt khóa'
            : isOpen
              ? 'Đóng & Chốt khóa chặn Quỷ'
              : 'Chốt khóa chặn Quỷ'
          : undefined,
      },
      0.42,
    );
  }

  // 3. Hiding spots (lockers, under desks, WC stalls)
  for (const spot of layout.hideSpots) {
    if (snapshot?.occupiedHideSpotIds.includes(spot.id)) continue;
    consider(spot.hideX, floorY + spot.hideEyeY, spot.hideZ, {
      kind: 'hide',
      id: spot.id,
      keyHint: 'E',
      label: `Trốn — ${spot.label}`,
    });
  }

  return best ? (best as { score: number; prompt: InteractionPrompt }).prompt : null;
}

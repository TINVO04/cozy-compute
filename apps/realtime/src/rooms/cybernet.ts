import { randomUUID } from 'node:crypto';
import type { Client } from '@colyseus/core';
import {
  CYBERNET_BLOCKERS,
  CYBERNET_COLS,
  CYBERNET_ROWS,
  CYBERNET_SPAWN,
  TILE,
  VAL_AGENT_IDS,
  ValorantMatchSim,
  type ValAbilitySlot,
  type ValAgentId,
  type ValBuyItemKind,
  type ValGameMode,
  type ValLobbySummary,
  type ValPhase,
  type ValPlayerInput,
  type ValShootOptions,
  type ValTeam,
  type ValUseAbilityOptions,
  type ValWeaponSlot,
} from '@cozy/game-data';
import { cleanChat } from '../chat.js';
import { isPlainObject, isSafeId } from '../security/guard.js';
import { BaseRoom, type WorldSpec } from './base.js';

const MAX_ACTIVE_MATCHES = 16;
const IDLE_MATCH_TTL_MS = 10 * 60 * 1000;
const SLOW_BROADCAST_INTERVAL_MS = 500;

const VALID_VAL_MODES: readonly ValGameMode[] = [
  'competitive_5v5',
  'swiftplay_5v5',
  'duel_1v1',
  'coop_bots',
  'range',
];
const VALID_VAL_TEAMS: readonly ValTeam[] = ['attack', 'defense'];
const VALID_VAL_BUY_KINDS: readonly ValBuyItemKind[] = ['weapon', 'shield', 'ability'];
const VALID_VAL_WEAPON_SLOTS: readonly ValWeaponSlot[] = ['primary', 'secondary', 'melee'];
const VALID_VAL_ABILITY_SLOTS: readonly ValAbilitySlot[] = ['C', 'Q', 'E', 'X'];

const HIGH_FREQ_PHASES = new Set<ValPhase>(['buy', 'combat', 'planted']);
const LOW_FREQ_PHASES = new Set<ValPhase>(['lobby', 'agent_select', 'round_end', 'halftime']);

export interface ValMatchEntry {
  matchId: string;
  name: string;
  sim: ValorantMatchSim;
  humanIds: Set<string>;
  lastActivityAt: number;
  lastBroadcastAt: number;
  lastPhase: ValPhase;
  dirty: boolean;
}

const VAL_ERROR_MESSAGES: Record<string, string> = {
  match_already_started: 'Trận đấu đã bắt đầu, không thể tham gia.',
  lobby_full: 'Phòng đấu đã đủ người chơi.',
  not_found: 'Không tìm thấy người chơi trong phòng.',
  not_in_lobby: 'Chỉ có thể đổi phe khi đang ở phòng chờ.',
  team_locked_for_mode: 'Chế độ này cố định phe, không thể đổi.',
  team_full: 'Phe này đã đủ thành viên.',
  invalid_phase: 'Không thể thực hiện thao tác ở giai đoạn hiện tại.',
  no_humans: 'Cần ít nhất 1 người chơi để bắt đầu.',
  not_agent_select: 'Không phải giai đoạn chọn Đặc Vụ.',
  already_locked: 'Bạn đã khóa Đặc Vụ rồi.',
  agent_taken_on_team: 'Đặc Vụ này đã được đồng đội chọn.',
  not_buy_phase: 'Chỉ có thể mua hoặc bán trong giai đoạn Mua Sắm.',
  invalid_player: 'Trạng thái người chơi không hợp lệ.',
  invalid_weapon: 'Vũ khí không hợp lệ.',
  insufficient_creds: 'Không đủ Creds để mua vật phẩm này.',
  invalid_shield: 'Loại giáp không hợp lệ.',
  already_equipped: 'Bạn đã trang bị loại giáp này rồi.',
  invalid_ability: 'Kỹ năng không hợp lệ.',
  ability_not_buyable: 'Kỹ năng này không thể mua thêm.',
  max_charges_reached: 'Kỹ năng đã đạt số lượt tối đa.',
  unknown_item_kind: 'Loại vật phẩm không hợp lệ.',
  nothing_to_sell: 'Không có vật phẩm nào mua trong hiệp này để hoàn tiền.',
  not_purchased_this_round: 'Chỉ có thể bán lại vật phẩm vừa mua trong hiệp này.',
  cannot_use_ability_in_phase: 'Chưa thể dùng kỹ năng ở giai đoạn này.',
  channeling_ult: 'Đang tụ chiêu cuối.',
  channeling_ability: 'Đang tụ kỹ năng.',
  reforming: 'Đang tái tạo thân thể.',
  dismissed: 'Đang trong trạng thái Bất Diệt.',
  no_soul_orb: 'Cần có Ngọc Linh Hồn để kích hoạt kỹ năng này.',
  anchor_out_of_range: 'Bạn đang ở ngoài phạm vi 18m của Điểm Hẹn.',
  ability_on_cooldown: 'Kỹ năng đang trong thời gian hồi chiêu.',
  ult_not_ready: 'Chiêu cuối chưa tích đủ điểm.',
  no_ability_charges: 'Đã hết lượt sử dụng kỹ năng này.',
  already_full_hp: 'Máu đã đầy.',
  no_wounded_ally: 'Không có đồng đội bị thương trong tầm hồi máu.',
  no_dead_ally_in_range: 'Không có đồng đội đã ngã trong tầm hồi sinh.',
  unsupported_ability: 'Kỹ năng không được hỗ trợ.',
};

function formatValError(reason?: string): string {
  if (reason && reason in VAL_ERROR_MESSAGES) {
    return VAL_ERROR_MESSAGES[reason]!;
  }
  return 'Thao tác không hợp lệ.';
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Authoritative multiplayer room for Cyber Game HNT Trảng Dài + Server-Authoritative VALORANT matches. */
export class CyberNetRoom extends BaseRoom {
  override maxClients = 60;

  private matches = new Map<string, ValMatchEntry>();
  private clientMatch = new Map<string, string>();
  private pendingInputs = new Map<string, ValPlayerInput>();
  private nextMatchSeq = 1;

  protected world(): WorldSpec {
    return {
      width: CYBERNET_COLS * TILE,
      height: CYBERNET_ROWS * TILE,
      blockers: CYBERNET_BLOCKERS,
      spawn: CYBERNET_SPAWN,
    };
  }

  protected presenceKey() {
    return 'cybernet:trangdai';
  }

  override onCreate() {
    this.setup();
    this.state.kind = 'cybernet';
    this.state.label = 'Cyber Game HNT Trảng Dài';

    // 1. List active Valorant lobbies
    this.onSecureMessage(
      'val:get_lobbies',
      { bucket: 'ws.val.lobby', capacity: 15, refillPerSec: 5, maxBytes: 256 },
      (client) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected) return;
        client.send('val:lobbies_update', this.getLobbySummaries());
      },
    );

    // 2. Create a new Valorant match lobby (or instant Range)
    this.onSecureMessage<{ mode?: unknown; name?: unknown }>(
      'val:create_lobby',
      { bucket: 'ws.val.lobby', capacity: 8, refillPerSec: 2, maxBytes: 512 },
      (client, msg) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected) return;
        if (msg !== undefined && !isPlainObject(msg)) {
          this.sendValError(client, 'invalid_payload', 'Dữ liệu tạo phòng không hợp lệ.');
          return;
        }

        const rawMode = msg?.mode;
        if (
          rawMode !== undefined &&
          (typeof rawMode !== 'string' || !VALID_VAL_MODES.includes(rawMode as ValGameMode))
        ) {
          this.sendValError(client, 'invalid_mode', 'Chế độ chơi VALORANT không hợp lệ.');
          return;
        }
        const mode: ValGameMode = (rawMode as ValGameMode | undefined) ?? 'duel_1v1';

        const rawName = msg?.name;
        if (rawName !== undefined && typeof rawName !== 'string') {
          this.sendValError(client, 'invalid_name', 'Tên phòng không hợp lệ.');
          return;
        }

        // Prune any stale idle lobbies before enforcing active cap
        this.pruneIdleMatches(Date.now());

        const currentMatchId = this.clientMatch.get(client.sessionId);
        const currentMatch = currentMatchId ? this.matches.get(currentMatchId) : undefined;
        const wouldFreeSlot = currentMatch ? currentMatch.humanIds.size <= 1 : false;
        const projectedCount = this.matches.size - (wouldFreeSlot ? 1 : 0);
        if (projectedCount >= MAX_ACTIVE_MATCHES) {
          this.sendValError(client, 'max_matches', 'Đã đạt giới hạn 16 phòng đấu VALORANT đang hoạt động.');
          return;
        }

        // Leave any existing match this client is currently in
        if (currentMatchId) {
          this.removeClientFromMatch(client.sessionId, false, false);
        }

        const playerName = player.name || 'Chiến Binh';
        const cleanedName = typeof rawName === 'string' ? cleanChat(rawName, 30) : '';
        const matchId = `val_${this.nextMatchSeq++}_${randomUUID().replace(/-/g, '').slice(0, 8)}`;

        const sim = new ValorantMatchSim({
          matchId,
          mode,
          hostId: client.sessionId,
          hostName: playerName,
          autoAddHost: true,
        });

        if (mode === 'range') {
          sim.startQuickMatch(client.sessionId, playerName, 'range', 'jett');
        }

        const now = Date.now();
        const entry: ValMatchEntry = {
          matchId,
          name: cleanedName || `Phòng của ${playerName}`,
          sim,
          humanIds: new Set([client.sessionId]),
          lastActivityAt: now,
          lastBroadcastAt: now,
          lastPhase: sim.getPhase(),
          dirty: false,
        };

        this.matches.set(matchId, entry);
        this.clientMatch.set(client.sessionId, matchId);

        client.send('val:match_joined', {
          matchId,
          myId: client.sessionId,
          snapshot: sim.getSnapshot(client.sessionId),
        });
        this.broadcastLobbiesUpdate();
      },
    );

    // 3. Join an existing lobby
    this.onSecureMessage<{ matchId?: unknown; preferredTeam?: unknown }>(
      'val:join_lobby',
      { bucket: 'ws.val.lobby', capacity: 10, refillPerSec: 3, maxBytes: 256 },
      (client, msg) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected) return;
        if (!isPlainObject(msg) || !isSafeId(msg.matchId)) {
          this.sendValError(client, 'invalid_match_id', 'Mã phòng đấu không hợp lệ.');
          return;
        }

        const preferredTeam = msg.preferredTeam;
        if (
          preferredTeam !== undefined &&
          (typeof preferredTeam !== 'string' || !VALID_VAL_TEAMS.includes(preferredTeam as ValTeam))
        ) {
          this.sendValError(client, 'invalid_team', 'Phe thi đấu không hợp lệ.');
          return;
        }

        const entry = this.matches.get(msg.matchId);
        if (!entry) {
          this.sendValError(client, 'match_not_found', 'Không tìm thấy phòng đấu này.');
          return;
        }

        const playerName = player.name || 'Chiến Binh';
        const prevMatchId = this.clientMatch.get(client.sessionId);
        const res = entry.sim.addHuman(client.sessionId, playerName, preferredTeam as ValTeam | undefined);
        if (!res.ok) {
          this.sendValError(client, res.reason ?? 'join_failed', formatValError(res.reason));
          return;
        }

        if (prevMatchId && prevMatchId !== entry.matchId) {
          this.removeClientFromMatch(client.sessionId, false, false);
        }

        this.pendingInputs.delete(client.sessionId);
        entry.humanIds.add(client.sessionId);
        entry.lastActivityAt = Date.now();
        this.clientMatch.set(client.sessionId, entry.matchId);

        client.send('val:match_joined', {
          matchId: entry.matchId,
          myId: client.sessionId,
          snapshot: entry.sim.getSnapshot(client.sessionId),
        });
        this.broadcastMatchState(entry);
        this.broadcastLobbiesUpdate();
      },
    );

    // 4. Leave current lobby/match
    this.onSecureMessage(
      'val:leave_lobby',
      { bucket: 'ws.val.lobby', capacity: 10, refillPerSec: 3, maxBytes: 256 },
      (client) => {
        this.removeClientFromMatch(client.sessionId, true, true);
      },
    );

    // 5. Switch team in lobby
    this.onSecureMessage<{ team?: unknown }>(
      'val:switch_team',
      { bucket: 'ws.val.lobby', capacity: 15, refillPerSec: 5, maxBytes: 256 },
      (client, msg) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected) return;
        if (
          !isPlainObject(msg) ||
          typeof msg.team !== 'string' ||
          !VALID_VAL_TEAMS.includes(msg.team as ValTeam)
        ) {
          this.sendValError(client, 'invalid_team', 'Phe thi đấu không hợp lệ.');
          return;
        }

        const entry = this.getClientMatch(client.sessionId);
        if (!entry) {
          this.sendValError(client, 'not_in_match', 'Bạn chưa tham gia phòng đấu nào.');
          return;
        }

        const res = entry.sim.switchTeam(client.sessionId, msg.team as ValTeam);
        if (!res.ok) {
          this.sendValError(client, res.reason ?? 'switch_team_failed', formatValError(res.reason));
          return;
        }

        entry.lastActivityAt = Date.now();
        this.broadcastMatchState(entry);
        this.broadcastLobbiesUpdate();
      },
    );

    // 6. Host starts Agent Select
    this.onSecureMessage(
      'val:start_select',
      { bucket: 'ws.val.lobby', capacity: 8, refillPerSec: 2, maxBytes: 256 },
      (client) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected) return;

        const entry = this.getClientMatch(client.sessionId);
        if (!entry) {
          this.sendValError(client, 'not_in_match', 'Bạn chưa tham gia phòng đấu nào.');
          return;
        }
        if (entry.sim.hostId !== client.sessionId) {
          this.sendValError(client, 'not_host', 'Chỉ chủ phòng mới có thể bắt đầu chọn Đặc Vụ.');
          return;
        }

        const res = entry.sim.startAgentSelect();
        if (!res.ok) {
          this.sendValError(client, res.reason ?? 'start_select_failed', formatValError(res.reason));
          return;
        }

        entry.lastActivityAt = Date.now();
        entry.lastPhase = entry.sim.getPhase();
        this.broadcastMatchState(entry);
        this.broadcastLobbiesUpdate();
      },
    );

    // 7. Pick Agent during Agent Select
    this.onSecureMessage<{ agent?: unknown }>(
      'val:pick_agent',
      { bucket: 'ws.val.lobby', capacity: 20, refillPerSec: 8, maxBytes: 256 },
      (client, msg) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected) return;
        if (
          !isPlainObject(msg) ||
          typeof msg.agent !== 'string' ||
          !VAL_AGENT_IDS.includes(msg.agent as ValAgentId)
        ) {
          this.sendValError(client, 'invalid_agent', 'Đặc Vụ không hợp lệ.');
          return;
        }

        const entry = this.getClientMatch(client.sessionId);
        if (!entry) {
          this.sendValError(client, 'not_in_match', 'Bạn chưa tham gia phòng đấu nào.');
          return;
        }

        const res = entry.sim.pickAgent(client.sessionId, msg.agent as ValAgentId);
        if (!res.ok) {
          this.sendValError(client, res.reason ?? 'pick_agent_failed', formatValError(res.reason));
          return;
        }

        entry.lastActivityAt = Date.now();
        this.broadcastMatchState(entry);
      },
    );

    // 8. Lock Agent
    this.onSecureMessage(
      'val:lock_agent',
      { bucket: 'ws.val.lobby', capacity: 10, refillPerSec: 4, maxBytes: 256 },
      (client) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected) return;

        const entry = this.getClientMatch(client.sessionId);
        if (!entry) {
          this.sendValError(client, 'not_in_match', 'Bạn chưa tham gia phòng đấu nào.');
          return;
        }

        const res = entry.sim.lockAgent(client.sessionId);
        if (!res.ok) {
          this.sendValError(client, res.reason ?? 'lock_agent_failed', formatValError(res.reason));
          return;
        }

        entry.lastActivityAt = Date.now();
        entry.lastPhase = entry.sim.getPhase();
        this.broadcastMatchState(entry);
        this.broadcastLobbiesUpdate();
      },
    );

    // 9. Buy weapon / shield / ability
    this.onSecureMessage<{ kind?: unknown; itemId?: unknown }>(
      'val:buy',
      { bucket: 'ws.val.buy', capacity: 25, refillPerSec: 10, maxBytes: 256 },
      (client, msg) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected) return;

        const entry = this.getClientMatch(client.sessionId);
        if (!entry) {
          this.sendValError(client, 'not_in_match', 'Bạn chưa tham gia phòng đấu nào.');
          return;
        }
        if (
          !isPlainObject(msg) ||
          typeof msg.kind !== 'string' ||
          !VALID_VAL_BUY_KINDS.includes(msg.kind as ValBuyItemKind) ||
          !isSafeId(msg.itemId)
        ) {
          this.sendValError(client, 'invalid_buy_item', 'Vật phẩm mua không hợp lệ.');
          return;
        }

        const res = entry.sim.buyItem(client.sessionId, msg.kind as ValBuyItemKind, msg.itemId);
        if (!res.ok) {
          this.sendValError(client, res.reason ?? 'buy_failed', formatValError(res.reason));
          return;
        }

        entry.lastActivityAt = Date.now();
        this.broadcastMatchState(entry);
      },
    );

    // 10. Sell item purchased this round
    this.onSecureMessage<{ kind?: unknown; itemId?: unknown }>(
      'val:sell',
      { bucket: 'ws.val.buy', capacity: 25, refillPerSec: 10, maxBytes: 256 },
      (client, msg) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected) return;

        const entry = this.getClientMatch(client.sessionId);
        if (!entry) {
          this.sendValError(client, 'not_in_match', 'Bạn chưa tham gia phòng đấu nào.');
          return;
        }
        if (
          !isPlainObject(msg) ||
          typeof msg.kind !== 'string' ||
          !VALID_VAL_BUY_KINDS.includes(msg.kind as ValBuyItemKind) ||
          !isSafeId(msg.itemId)
        ) {
          this.sendValError(client, 'invalid_sell_item', 'Vật phẩm bán không hợp lệ.');
          return;
        }

        const res = entry.sim.sellItem(client.sessionId, msg.kind as ValBuyItemKind, msg.itemId);
        if (!res.ok) {
          this.sendValError(client, res.reason ?? 'sell_failed', formatValError(res.reason));
          return;
        }

        entry.lastActivityAt = Date.now();
        this.broadcastMatchState(entry);
      },
    );

    // 11. Ready up in Buy Phase
    this.onSecureMessage<{ ready?: unknown }>(
      'val:ready_buy',
      { bucket: 'ws.val.buy', capacity: 10, refillPerSec: 4, maxBytes: 256 },
      (client, msg) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected) return;

        const entry = this.getClientMatch(client.sessionId);
        if (!entry) {
          this.sendValError(client, 'not_in_match', 'Bạn chưa tham gia phòng đấu nào.');
          return;
        }

        const ready = isPlainObject(msg) && typeof msg.ready === 'boolean' ? msg.ready : true;
        const prevPhase = entry.sim.getPhase();
        const res = entry.sim.setBuyReady(client.sessionId, ready);
        if (!res.ok) {
          this.sendValError(client, res.reason ?? 'ready_failed', formatValError(res.reason));
          return;
        }

        entry.lastActivityAt = Date.now();
        const nextPhase = entry.sim.getPhase();
        entry.lastPhase = nextPhase;
        this.broadcastMatchState(entry);
        if (nextPhase !== prevPhase) {
          this.broadcastLobbiesUpdate();
        }
      },
    );

    // 12. Movement / look input (strictly buffered per 50ms tick -> anti-speedhack)
    this.onSecureMessage<Record<string, unknown>>(
      'val:input',
      {
        bucket: 'ws.val.input',
        capacity: 35,
        refillPerSec: 25,
        maxBytes: 512,
        rejectNonFinite: false,
      },
      (client, msg) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected) return;
        if (!isPlainObject(msg)) return;

        if (
          !isFiniteNumber(msg.forward) ||
          !isFiniteNumber(msg.right) ||
          !isFiniteNumber(msg.yaw) ||
          !isFiniteNumber(msg.pitch) ||
          typeof msg.jump !== 'boolean' ||
          typeof msg.crouch !== 'boolean' ||
          typeof msg.walk !== 'boolean'
        ) {
          return;
        }
        if (msg.seq !== undefined && !isFiniteNumber(msg.seq)) {
          return;
        }

        const entry = this.getClientMatch(client.sessionId);
        if (!entry) return;

        this.pendingInputs.set(client.sessionId, {
          seq: typeof msg.seq === 'number' ? msg.seq : 0,
          forward: Math.max(-1, Math.min(1, msg.forward)),
          right: Math.max(-1, Math.min(1, msg.right)),
          yaw: msg.yaw,
          pitch: msg.pitch,
          jump: msg.jump,
          crouch: msg.crouch,
          walk: msg.walk,
        });
        entry.lastActivityAt = Date.now();
      },
    );

    // 13. Switch active weapon slot
    this.onSecureMessage<{ slot?: unknown }>(
      'val:switch_weapon',
      { bucket: 'ws.val.action', capacity: 25, refillPerSec: 12, maxBytes: 256 },
      (client, msg) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected) return;
        if (
          !isPlainObject(msg) ||
          typeof msg.slot !== 'string' ||
          !VALID_VAL_WEAPON_SLOTS.includes(msg.slot as ValWeaponSlot)
        ) {
          return;
        }

        const entry = this.getClientMatch(client.sessionId);
        if (!entry) return;

        const res = entry.sim.switchWeapon(client.sessionId, msg.slot as ValWeaponSlot);
        if (res.ok) {
          entry.lastActivityAt = Date.now();
          this.broadcastMatchState(entry);
        }
      },
    );

    // 14. Start weapon reload
    this.onSecureMessage(
      'val:reload',
      { bucket: 'ws.val.action', capacity: 15, refillPerSec: 6, maxBytes: 256 },
      (client) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected) return;

        const entry = this.getClientMatch(client.sessionId);
        if (!entry) return;

        const res = entry.sim.startReload(client.sessionId);
        if (res.ok) {
          entry.lastActivityAt = Date.now();
          this.broadcastMatchState(entry);
        }
      },
    );

    // 15. Authoritative hitscan / knife / ult shoot
    this.onSecureMessage<Record<string, unknown>>(
      'val:shoot',
      {
        bucket: 'ws.val.shoot',
        capacity: 25,
        refillPerSec: 18,
        maxBytes: 512,
        rejectNonFinite: false,
      },
      (client, msg) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected) return;
        if (!isPlainObject(msg)) return;

        if (!isFiniteNumber(msg.aimYaw) || !isFiniteNumber(msg.aimPitch)) return;
        if (msg.secondaryFire !== undefined && typeof msg.secondaryFire !== 'boolean') return;
        if (msg.ads !== undefined && typeof msg.ads !== 'boolean') return;

        const entry = this.getClientMatch(client.sessionId);
        if (!entry) return;

        const opts: ValShootOptions = {
          aimYaw: msg.aimYaw,
          aimPitch: msg.aimPitch,
          ...(msg.secondaryFire !== undefined ? { secondaryFire: msg.secondaryFire } : {}),
          ...(msg.ads !== undefined ? { ads: msg.ads } : {}),
        };

        const res = entry.sim.handleShoot(client.sessionId, opts);
        if (res.ok || res.reason === 'empty_mag') {
          entry.lastActivityAt = Date.now();
          this.broadcastMatchState(entry);
        }
      },
    );

    // 16. Cast Agent Ability (C / Q / E / X)
    this.onSecureMessage<Record<string, unknown>>(
      'val:ability',
      {
        bucket: 'ws.val.action',
        capacity: 20,
        refillPerSec: 10,
        maxBytes: 768,
        rejectNonFinite: false,
      },
      (client, msg) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected) return;
        if (!isPlainObject(msg)) return;

        if (typeof msg.slot !== 'string' || !VALID_VAL_ABILITY_SLOTS.includes(msg.slot as ValAbilitySlot)) {
          return;
        }
        if (msg.altFire !== undefined && typeof msg.altFire !== 'boolean') return;
        if (msg.rotateWall !== undefined && typeof msg.rotateWall !== 'boolean') return;
        if (msg.chargeRatio !== undefined && !isFiniteNumber(msg.chargeRatio)) return;
        if (msg.bounces !== undefined && !isFiniteNumber(msg.bounces)) return;
        if (msg.targetX !== undefined && !isFiniteNumber(msg.targetX)) return;
        if (msg.targetZ !== undefined && !isFiniteNumber(msg.targetZ)) return;

        let validatedTargets: Array<{ x: number; z: number }> | undefined;
        if (msg.targets !== undefined) {
          if (!Array.isArray(msg.targets) || msg.targets.length > 3) return;
          validatedTargets = [];
          for (const entryItem of msg.targets) {
            if (!isPlainObject(entryItem) || !isFiniteNumber(entryItem.x) || !isFiniteNumber(entryItem.z)) {
              return;
            }
            validatedTargets.push({ x: entryItem.x, z: entryItem.z });
          }
        }

        const entry = this.getClientMatch(client.sessionId);
        if (!entry) return;

        const opts: ValUseAbilityOptions = {};
        if (msg.altFire !== undefined) opts.altFire = msg.altFire;
        if (msg.rotateWall !== undefined) opts.rotateWall = msg.rotateWall;
        if (msg.chargeRatio !== undefined) opts.chargeRatio = msg.chargeRatio;
        if (msg.bounces !== undefined) opts.bounces = msg.bounces;
        if (msg.targetX !== undefined) opts.targetX = msg.targetX;
        if (msg.targetZ !== undefined) opts.targetZ = msg.targetZ;
        if (validatedTargets !== undefined) opts.targets = validatedTargets;

        const res = entry.sim.useAbility(client.sessionId, msg.slot as ValAbilitySlot, opts);
        if (!res.ok) {
          this.sendValError(client, res.reason ?? 'ability_failed', formatValError(res.reason));
          return;
        }

        entry.lastActivityAt = Date.now();
        this.broadcastMatchState(entry);
      },
    );

    // 17. Spike plant / defuse hold toggle
    this.onSecureMessage<{ holding?: unknown }>(
      'val:spike_action',
      { bucket: 'ws.val.action', capacity: 20, refillPerSec: 10, maxBytes: 256 },
      (client, msg) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected) return;
        if (!isPlainObject(msg) || typeof msg.holding !== 'boolean') return;

        const entry = this.getClientMatch(client.sessionId);
        if (!entry) return;

        const res = entry.sim.handleSpikeAction(client.sessionId, msg.holding);
        if (res.ok) {
          entry.lastActivityAt = Date.now();
          this.broadcastMatchState(entry);
        }
      },
    );

    // 18. Rematch after match_end
    this.onSecureMessage(
      'val:rematch',
      { bucket: 'ws.val.lobby', capacity: 6, refillPerSec: 2, maxBytes: 256 },
      (client) => {
        const player = this.state.players.get(client.sessionId);
        if (!player?.connected) return;

        const entry = this.getClientMatch(client.sessionId);
        if (!entry) {
          this.sendValError(client, 'not_in_match', 'Bạn chưa tham gia phòng đấu nào.');
          return;
        }
        if (entry.sim.getPhase() !== 'match_end') {
          this.sendValError(client, 'match_not_finished', 'Trận đấu chưa kết thúc.');
          return;
        }

        const humans: { id: string; name: string; team: ValTeam }[] = [];
        for (const sid of entry.humanIds) {
          const roomPlayer = this.state.players.get(sid);
          const prevPart = entry.sim.getParticipant(sid);
          const name = roomPlayer?.name || prevPart?.name || 'Chiến Binh';
          const team: ValTeam = prevPart?.team ?? 'attack';
          humans.push({ id: sid, name, team });
        }

        if (humans.length === 0) {
          this.matches.delete(entry.matchId);
          this.broadcastLobbiesUpdate();
          return;
        }

        const hostHuman = humans.find((h) => h.id === entry.sim.hostId) ?? humans[0]!;
        const mode = entry.sim.getMode();

        const freshSim = new ValorantMatchSim({
          matchId: entry.matchId,
          mode,
          hostId: hostHuman.id,
          hostName: hostHuman.name,
          autoAddHost: false,
        });

        for (const h of humans) {
          freshSim.addHuman(h.id, h.name, h.team);
          this.pendingInputs.delete(h.id);
        }

        if (mode === 'range') {
          freshSim.startQuickMatch(hostHuman.id, hostHuman.name, 'range', 'jett');
        } else {
          freshSim.startAgentSelect();
        }

        const now = Date.now();
        entry.sim = freshSim;
        entry.lastActivityAt = now;
        entry.lastPhase = freshSim.getPhase();
        entry.dirty = false;

        for (const c of this.clients) {
          if (entry.humanIds.has(c.sessionId)) {
            c.send('val:match_joined', {
              matchId: entry.matchId,
              myId: c.sessionId,
              snapshot: freshSim.getSnapshot(c.sessionId),
            });
          }
        }
        this.broadcastMatchState(entry);
        this.broadcastLobbiesUpdate();
      },
    );
  }

  protected override tick(dtMs: number) {
    super.tick(dtMs);

    const safeDtMs = Number.isFinite(dtMs) ? Math.max(0, Math.min(250, dtMs)) : 50;
    const dtSec = safeDtMs / 1000;
    const now = Date.now();
    let lobbiesChanged = false;

    for (const [matchId, entry] of [...this.matches.entries()]) {
      if (entry.humanIds.size === 0) {
        this.matches.delete(matchId);
        lobbiesChanged = true;
        continue;
      }

      const phaseBefore = entry.sim.getPhase();
      if (
        (phaseBefore === 'lobby' || phaseBefore === 'match_end') &&
        now - entry.lastActivityAt > IDLE_MATCH_TTL_MS
      ) {
        this.disposeIdleMatch(entry);
        lobbiesChanged = true;
        continue;
      }

      // Apply at most one buffered input per human per server tick (20 Hz anti-speedhack)
      for (const sid of entry.humanIds) {
        const input = this.pendingInputs.get(sid);
        if (input) {
          this.pendingInputs.delete(sid);
          entry.sim.applyInput(sid, input, dtSec);
        }
      }

      entry.sim.step(dtSec);

      const phaseAfter = entry.sim.getPhase();
      if (phaseAfter !== entry.lastPhase) {
        entry.lastPhase = phaseAfter;
        entry.dirty = true;
        entry.lastActivityAt = now;
        lobbiesChanged = true;
      }

      if (HIGH_FREQ_PHASES.has(phaseAfter)) {
        this.broadcastMatchState(entry);
      } else if (LOW_FREQ_PHASES.has(phaseAfter)) {
        if (entry.dirty || now - entry.lastBroadcastAt >= SLOW_BROADCAST_INTERVAL_MS) {
          this.broadcastMatchState(entry);
        }
      } else if (entry.dirty) {
        // e.g. final transition into match_end
        this.broadcastMatchState(entry);
      }
    }

    if (lobbiesChanged) {
      this.broadcastLobbiesUpdate();
    }
  }

  override async onLeave(client: Client, consented = false) {
    this.pendingInputs.delete(client.sessionId);
    await super.onLeave(client, consented);
    // Respect BaseRoom's 20-second reconnect grace window
    if (this.state.players.has(client.sessionId)) return;
    this.removeClientFromMatch(client.sessionId, false, true);
  }

  protected override removePlayer(sessionId: string) {
    super.removePlayer(sessionId);
    // Also clean up if BaseRoom forcibly evicted a duplicate-tab session
    this.removeClientFromMatch(sessionId, false, true);
  }

  override onDispose() {
    this.matches.clear();
    this.clientMatch.clear();
    this.pendingInputs.clear();
  }

  private getClientMatch(sessionId: string): ValMatchEntry | undefined {
    const matchId = this.clientMatch.get(sessionId);
    if (!matchId) return undefined;
    const entry = this.matches.get(matchId);
    if (!entry || !entry.humanIds.has(sessionId)) {
      this.clientMatch.delete(sessionId);
      return undefined;
    }
    return entry;
  }

  private removeClientFromMatch(sessionId: string, sendLeftToClient: boolean, broadcastLobbies = true): void {
    this.pendingInputs.delete(sessionId);
    const matchId = this.clientMatch.get(sessionId);
    if (!matchId) return;

    this.clientMatch.delete(sessionId);
    const entry = this.matches.get(matchId);

    if (sendLeftToClient) {
      const leavingClient = this.clients.find((c) => c.sessionId === sessionId);
      leavingClient?.send('val:match_left', { matchId });
    }

    if (!entry) {
      if (broadcastLobbies) this.broadcastLobbiesUpdate();
      return;
    }

    entry.humanIds.delete(sessionId);
    entry.sim.removeHuman(sessionId);
    entry.lastActivityAt = Date.now();

    if (entry.humanIds.size === 0) {
      this.matches.delete(matchId);
    } else {
      // If all remaining humans already locked/readied, advance immediately rather than stalling on a leaver
      const phase = entry.sim.getPhase();
      if (phase === 'agent_select') {
        const remainingHumans = [...entry.humanIds]
          .map((sid) => entry.sim.getParticipant(sid))
          .filter((p): p is NonNullable<typeof p> => Boolean(p && !p.isBot));
        if (remainingHumans.length > 0 && remainingHumans.every((h) => h.agentLocked)) {
          entry.sim.lockAgent(remainingHumans[0]!.id);
        }
      } else if (phase === 'buy') {
        const remainingAlive = [...entry.humanIds]
          .map((sid) => entry.sim.getParticipant(sid))
          .filter((p): p is NonNullable<typeof p> => Boolean(p && !p.isBot && p.alive));
        if (remainingAlive.length > 0 && remainingAlive.every((h) => h.buyReady)) {
          entry.sim.setBuyReady(remainingAlive[0]!.id, true);
        }
      }
      entry.lastPhase = entry.sim.getPhase();
      this.broadcastMatchState(entry);
    }

    if (broadcastLobbies) {
      this.broadcastLobbiesUpdate();
    }
  }

  private pruneIdleMatches(now: number): boolean {
    let changed = false;
    for (const [matchId, entry] of [...this.matches.entries()]) {
      if (entry.humanIds.size === 0) {
        this.matches.delete(matchId);
        changed = true;
        continue;
      }
      const phase = entry.sim.getPhase();
      if ((phase === 'lobby' || phase === 'match_end') && now - entry.lastActivityAt > IDLE_MATCH_TTL_MS) {
        this.disposeIdleMatch(entry);
        changed = true;
      }
    }
    return changed;
  }

  private disposeIdleMatch(entry: ValMatchEntry): void {
    for (const sid of entry.humanIds) {
      this.clientMatch.delete(sid);
      this.pendingInputs.delete(sid);
      const c = this.clients.find((cl) => cl.sessionId === sid);
      c?.send('val:match_left', { matchId: entry.matchId, reason: 'idle_timeout' });
    }
    entry.humanIds.clear();
    this.matches.delete(entry.matchId);
  }

  private sendValError(client: Client, code: string, message: string): void {
    client.send('val:error', { code, message });
  }

  private broadcastMatchState(entry: ValMatchEntry): void {
    const snapshot = entry.sim.getSnapshot();
    for (const c of this.clients) {
      if (!entry.humanIds.has(c.sessionId)) continue;
      if (this.state.players.get(c.sessionId)?.connected === false) continue;
      c.send('val:match_state', snapshot);
    }
    entry.lastBroadcastAt = Date.now();
    entry.dirty = false;
  }

  private getLobbySummaries(): ValLobbySummary[] {
    const summaries: ValLobbySummary[] = [];
    for (const entry of this.matches.values()) {
      if (entry.humanIds.size > 0) {
        summaries.push(entry.sim.getLobbySummary());
      }
    }
    return summaries;
  }

  private broadcastLobbiesUpdate(): void {
    const summaries = this.getLobbySummaries();
    for (const c of this.clients) {
      c.send('val:lobbies_update', summaries);
    }
  }
}

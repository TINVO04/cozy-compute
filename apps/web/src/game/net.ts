import { Client, type Room } from 'colyseus.js';
import type { WeatherTelemetry } from '@cozy/game-data';
import { api, session, triggerUnauthorized } from '../lib/api';
import {
  computeJitteredBackoff,
  formatCooldownVi,
  getCooldownRemainingSec,
  setCooldown,
} from '../lib/cooldown';
import { sanitizeDisplayText } from '../lib/sanitize';
import { localStore, sessionStore, STORAGE_KEYS } from '../lib/storage';
import { useUi } from '../lib/store';
import { resolveEndpoint } from '../lib/endpoints';
import { acceptWorldWeather } from './weather-sync';

function resolveWsUrl(): string {
  const env = import.meta.env.VITE_REALTIME_URL as string | undefined;
  return resolveEndpoint(env, typeof window === 'undefined' ? undefined : window.location, 'realtime');
}

const WS = resolveWsUrl();
const MAX_AUTO_RETRIES = 10;
const MANUAL_RETRY_DEBOUNCE_MS = 1500;

export const WS_CLOSE = {
  OTHER_TAB: 4001,
  SUSPENDED: 4003,
  EMAIL_UNVERIFIED: 4004,
  RATE_LIMITED: 4029,
  BLOCKED: 4403,
} as const;

export interface SecurityCooldownNotice {
  kind: 'muted' | 'rate_limited' | 'ws_flood';
  retryAfterSec: number;
  bucket?: string;
  text: string;
}

type Listener = (room: Room) => void;

/**
 * Owns the single active Colyseus room. Handles reconnection with jittered exponential backoff,
 * server security close codes (4029/4403), offline/visibility awareness, and room transfer.
 */
class Net {
  private client = new Client(WS);
  room: Room | null = null;
  private listeners = new Set<Listener>();
  private target:
    | { name: 'cave'; ownerId: string }
    | { name: 'martial' }
    | { name: 'guardian' }
    | { name: 'showroom' }
    | { name: 'town'; from?: string; vehicle?: string }
    | { name: 'apartment'; ownerId: string }
    | {
        name: 'horror';
        roomKey: string;
        mode: 'solo' | 'coop';
        lobbyCode?: string | null;
        partyId?: string | null;
      }
    | { name: 'company' }
    | { name: 'university' }
    | { name: 'comga' }
    | { name: 'bida' }
    | { name: 'cybernet' }
    | { name: 'farm'; ownerId: string; farmToken?: string; vehicle?: string; from?: 'town' | 'farm_valley' }
    | { name: 'farm_valley'; ownerId: string; farmToken?: string; vehicle?: string; from?: 'farm' }
    | { name: 'ocean' } = {
    name: 'town',
  };
  /** In-memory PIN auth tokens per farm owner (never persisted to storage, cleared on disconnect). */
  private farmTokens = new Map<string, string>();
  private retry = 0;
  private retryTimer: number | undefined;
  private closedByUs = false;
  private pausedForOfflineOrHidden = false;
  private lastManualRetryAt = 0;
  private subscriptions = new Map<(data: unknown) => void, () => void>();
  private messageHandlers = new Map<string, Set<(data: unknown) => void>>();
  /** Incremented on every connect/disconnect so late join results from superseded attempts are discarded. */
  private generation = 0;
  /** Connection attempts run one at a time so the server never sees two joins racing for the same player. */
  private queue: Promise<void> = Promise.resolve();

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        if (this.pausedForOfflineOrHidden && !this.closedByUs && !this.room && session.get()) {
          this.pausedForOfflineOrHidden = false;
          this.retry = 0;
          this.scheduleRetry();
        }
      });
      document.addEventListener('visibilitychange', () => {
        if (
          !document.hidden &&
          this.pausedForOfflineOrHidden &&
          !this.closedByUs &&
          !this.room &&
          session.get()
        ) {
          this.pausedForOfflineOrHidden = false;
          this.scheduleRetry();
        }
      });
      // iOS Safari bfcache / app-switch recovery: cleanly re-attach session without stranding offline
      window.addEventListener('pageshow', (e) => {
        if (e.persisted && !this.closedByUs && !this.room && session.get()) {
          this.pausedForOfflineOrHidden = false;
          this.retry = 0;
          this.scheduleRetry();
        }
      });
    }
  }

  onRoom(fn: Listener) {
    this.listeners.add(fn);
    if (this.room && !this.closedByUs) fn(this.room);
    return () => this.listeners.delete(fn);
  }

  connect(target = this.target): Promise<void> {
    this.target = target;
    this.closedByUs = false;
    this.pausedForOfflineOrHidden = false;
    const gen = ++this.generation;
    this.queue = this.queue.then(() => this.doConnect(target, gen));
    return this.queue;
  }

  private async leaveRoomSafely(room: Room | null): Promise<void> {
    if (!room) return;
    const rawConn = (
      room as unknown as {
        connection?: {
          ws?: { readyState?: number; close?: () => void };
          transport?: { ws?: { readyState?: number; close?: () => void } };
          isOpen?: boolean;
          close?: () => void;
        };
      }
    ).connection;
    const ws = rawConn?.ws ?? rawConn?.transport?.ws;
    const forceClose = () => {
      try {
        rawConn?.close?.();
      } catch {
        /* ignore */
      }
      try {
        ws?.close?.();
      } catch {
        /* ignore */
      }
    };
    // WebSocket.CONNECTING = 0, WebSocket.OPEN = 1
    if (ws && typeof ws.readyState === 'number' && ws.readyState !== 0 && ws.readyState !== 1) {
      forceClose();
      return;
    }
    let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
    try {
      await Promise.race([
        room.leave(true).catch(() => undefined),
        new Promise<void>((resolve) => {
          timer = globalThis.setTimeout(() => {
            forceClose();
            resolve();
          }, 1200);
        }),
      ]);
    } finally {
      if (timer !== undefined) globalThis.clearTimeout(timer);
    }
  }

  private async doConnect(target: Net['target'], gen: number): Promise<void> {
    if (gen !== this.generation) return;
    const ui = useUi.getState();
    const token = session.get();
    if (!token) return;

    const cooldownSec = getCooldownRemainingSec('ws:reconnect');
    if (cooldownSec > 0) {
      ui.setConnection('offline');
      ui.setConnectionNote(
        `Bạn đang trong thời gian chờ bảo vệ chống spam. Vui lòng thử kết nối lại sau ${formatCooldownVi(cooldownSec)}.`,
        false,
      );
      return;
    }

    ui.setConnection(this.room ? 'reconnecting' : 'connecting');
    if (this.room) {
      const prev = this.room;
      this.room = null;
      this.closedByUs = true;
      await this.leaveRoomSafely(prev);
    }
    if (gen !== this.generation) return;
    // Reset closedByUs BEFORE joinOrCreate so any transient failure or fallback-to-town can schedule retries.
    this.closedByUs = false;
    try {
      const room =
        target.name === 'cave'
          ? await this.client.joinOrCreate('cave', { token, ownerId: target.ownerId })
          : target.name === 'town'
            ? await this.client.joinOrCreate('town', { token, from: target.from, vehicle: target.vehicle })
            : target.name === 'horror'
              ? await this.client.joinOrCreate('horror', {
                  token,
                  roomKey: target.roomKey,
                  mode: target.mode,
                  lobbyCode: target.lobbyCode ?? undefined,
                  partyId: target.partyId ?? undefined,
                })
              : target.name === 'university'
                ? await this.client.joinOrCreate('university', { token })
                : target.name === 'comga'
                  ? await this.client.joinOrCreate('comga', { token })
                  : target.name === 'company' ||
                      target.name === 'bida' ||
                      target.name === 'cybernet' ||
                      target.name === 'martial' ||
                      target.name === 'guardian' ||
                      target.name === 'showroom'
                    ? await this.client.joinOrCreate(target.name, { token })
                    : target.name === 'ocean'
                      ? await this.client.joinOrCreate('ocean', { token })
                      : target.name === 'farm'
                        ? await this.client.joinOrCreate('farm', {
                            token,
                            ownerId: target.ownerId,
                            farmToken: target.farmToken ?? this.farmTokens.get(target.ownerId),
                            vehicle: target.vehicle,
                            from: target.from,
                          })
                        : target.name === 'farm_valley'
                          ? await this.client.joinOrCreate('farm_valley', {
                              token,
                              ownerId: target.ownerId,
                              farmToken: target.farmToken ?? this.farmTokens.get(target.ownerId),
                              vehicle: target.vehicle,
                              from: target.from,
                            })
                          : await this.client.joinOrCreate('apartment', { token, ownerId: target.ownerId });
      if (gen !== this.generation) {
        await this.leaveRoomSafely(room);
        return;
      }
      this.attach(room);
    } catch (err) {
      if (gen !== this.generation) return;
      console.warn('[net] join failed', err);
      const rawMsg = err instanceof Error ? err.message : String(err);
      const msg = sanitizeDisplayText(rawMsg, { maxLen: 220 }) || 'Không thể kết nối phòng chơi.';
      const lower = rawMsg.toLowerCase();

      if (lower.includes('403') || lower.includes('ip_blocked') || lower.includes('account_blocked')) {
        sessionStore.remove(STORAGE_KEYS.RECONNECT);
        ui.setConnection('offline');
        ui.setConnectionNote('Kết nối bị chặn bởi hệ thống bảo vệ máy chủ.', true);
        ui.toast({ kind: 'error', title: 'Truy cập bị từ chối', body: msg });
        return;
      }

      if (
        lower.includes('429') ||
        lower.includes('rate_limited') ||
        lower.includes('too many') ||
        lower.includes('ws_flood')
      ) {
        setCooldown('ws:reconnect', 15, msg);
        ui.setConnection('offline');
        ui.setConnectionNote(
          'Bạn kết nối quá nhanh so với giới hạn máy chủ. Vui lòng chờ hết đếm ngược rồi thử lại.',
          false,
        );
        ui.toast({ kind: 'error', title: 'Tạm giới hạn kết nối', body: msg });
        return;
      }

      if (
        target.name === 'showroom' ||
        target.name === 'martial' ||
        target.name === 'guardian' ||
        target.name === 'apartment' ||
        target.name === 'horror' ||
        target.name === 'farm' ||
        target.name === 'farm_valley' ||
        target.name === 'cave'
      ) {
        ui.toast({
          kind: 'error',
          title:
            target.name === 'showroom'
              ? 'Chưa thể vào Gara Bạc Hà'
              : target.name === 'martial'
                ? 'Chưa thể vào võ đường'
                : target.name === 'guardian'
                  ? 'Chưa thể vào Điện Thủ Hộ'
                  : target.name === 'horror'
                    ? 'Chưa thể vào VietProDev Ca Đêm'
                    : target.name === 'farm_valley'
                      ? 'Không thể vào Thung Lũng Hoa'
                      : target.name === 'cave'
                        ? 'Không thể vào Hang Ngọc'
                        : target.name === 'farm'
                          ? 'Không thể vào trang trại'
                          : 'Không thể vào căn hộ',
          body: msg,
        });
        ui.setRoom({ kind: 'town', label: 'Thị trấn' });
        this.target = { name: 'town' };
        this.scheduleRetry();
        return;
      }
      this.scheduleRetry();
    }
  }

  private attach(room: Room) {
    this.room = room;
    this.retry = 0;
    this.closedByUs = false;
    this.pausedForOfflineOrHidden = false;
    const ui = useUi.getState();
    ui.setConnection('online');
    sessionStore.set(STORAGE_KEYS.RECONNECT, room.reconnectionToken);
    // An answer that comes late must not take somebody away from where they have gone since.
    const here = () => this.room === room;
    room.onMessage('showroom:travel', () => {
      if (!here()) return;
      const state = useUi.getState();
      state.setPanel(null);
      state.setZone(null);
      state.setRoom({ kind: 'showroom', label: 'Phòng trưng bày · Gara Bạc Hà' });
      void this.connect({ name: 'showroom' });
    });
    room.onMessage('martial:travel', () => {
      if (!here()) return;
      useUi.getState().setZone(null);
      useUi.getState().setRoom({ kind: 'martial', label: 'Đại hội Võ thuật' });
      void this.connect({ name: 'martial' });
    });
    room.onMessage('cave:guardian', () => {
      if (!here()) return;
      const state = useUi.getState();
      state.setPanel(null);
      state.setZone(null);
      // Seen and fought as any hall of the cave is.
      state.setRoom({ kind: 'cave', label: 'Điện Thủ Hộ' });
      void this.connect({ name: 'guardian' });
    });
    room.onMessage('guardian:home', () => {
      if (room.name === 'guardian' && this.room === room) void this.goCave();
    });
    room.onMessage('farm:travel_valley', (m?: { ownerId?: string; label?: string }) => {
      const state = useUi.getState();
      const ownerId =
        (typeof m?.ownerId === 'string' && m.ownerId) ||
        state.farmOwnerId ||
        state.room.ownerId ||
        state.myUserId;
      if (!ownerId) return;
      const safeLabel = sanitizeDisplayText(m?.label, { maxLen: 64 }) || 'Thung Lũng Hoa & Cảng Chợ Nổi';
      void this.goFarmValley(ownerId, safeLabel);
    });
    room.onMessage('farm:travel_main', (m?: { ownerId?: string; label?: string }) => {
      const state = useUi.getState();
      const ownerId =
        (typeof m?.ownerId === 'string' && m.ownerId) ||
        state.farmOwnerId ||
        state.room.ownerId ||
        state.myUserId;
      if (!ownerId) return;
      const safeLabel = sanitizeDisplayText(m?.label, { maxLen: 64 }) || 'Trang Trại Cá Nhân';
      void this.goFarm(ownerId, safeLabel, undefined, undefined, 'farm_valley');
    });
    room.onMessage('chat', (m: { from: string; userId: string; name: string; text: string; at: number }) => {
      const text = sanitizeDisplayText(m?.text, { maxLen: 140 });
      const name = sanitizeDisplayText(m?.name, { maxLen: 32 }) || 'Cư dân';
      if (!text) return;
      useUi.getState().pushChat({
        from: String(m.from ?? ''),
        userId: String(m.userId ?? ''),
        name,
        text,
        at: typeof m.at === 'number' && Number.isFinite(m.at) ? m.at : Date.now(),
      });
    });
    room.onMessage('notice', (m: { kind: string; text: string }) => {
      const text = sanitizeDisplayText(m?.text, { maxLen: 220 });
      if (!text) return;
      useUi
        .getState()
        .toast({ kind: m.kind === 'warning' || m.kind === 'error' ? 'error' : 'info', title: text });
    });
    room.onMessage('security:cooldown', (m: SecurityCooldownNotice) => {
      const secs = Math.max(1, Math.min(3600, Math.ceil(Number(m?.retryAfterSec) || 10)));
      const text =
        sanitizeDisplayText(m?.text, { maxLen: 220 }) ||
        `Bạn thao tác quá nhanh. Vui lòng chờ ${formatCooldownVi(secs)}.`;
      if (m?.kind === 'muted') {
        setCooldown('ws:chat', secs, text);
      } else if (m?.kind === 'ws_flood') {
        setCooldown('ws:reconnect', secs, text);
      } else {
        setCooldown(m?.bucket ? `ws:${m.bucket}` : 'ws:action', secs, text);
      }
      useUi.getState().toast({ kind: 'error', title: 'Giới hạn chống spam', body: text });
    });
    room.onMessage('weather:updated', (weather: WeatherTelemetry) => {
      acceptWorldWeather(weather);
    });
    for (const [type, handlers] of this.messageHandlers) {
      for (const handler of handlers) {
        this.subscriptions.get(handler)?.();
        this.subscriptions.set(handler, room.onMessage(type, handler));
      }
    }
    room.onMessage('*', () => undefined);
    room.onLeave((code) => {
      if (this.room !== room) return;
      this.room = null;
      if (this.closedByUs) return;
      const state = useUi.getState();
      if (code === WS_CLOSE.OTHER_TAB) {
        state.setConnection('offline');
        state.setConnectionNote('Bạn đã mở game ở một thẻ trình duyệt hoặc thiết bị khác.', false);
        state.toast({ kind: 'info', title: 'Bạn đã mở game ở một thẻ trình duyệt khác.' });
        return;
      }
      if (code === WS_CLOSE.EMAIL_UNVERIFIED) {
        sessionStore.remove(STORAGE_KEYS.RECONNECT);
        state.setConnection('offline');
        const email = localStore.get(STORAGE_KEYS.LAST_EMAIL) || '';
        triggerUnauthorized({
          mode: 'reverify',
          email,
          message:
            'Quản trị viên đã yêu cầu bạn xác thực lại email. Mã OTP 6 chữ số đã được gửi tới email của bạn.',
        });
        return;
      }
      if (code === WS_CLOSE.SUSPENDED) {
        sessionStore.remove(STORAGE_KEYS.RECONNECT);
        state.setConnection('offline');
        const email = localStore.get(STORAGE_KEYS.LAST_EMAIL) || '';
        triggerUnauthorized({
          mode: 'login',
          email,
          message: 'Tài khoản của bạn đã bị ngắt kết nối hoặc tạm khóa.',
        });
        return;
      }
      if (code === WS_CLOSE.RATE_LIMITED) {
        sessionStore.remove(STORAGE_KEYS.RECONNECT);
        const existing = getCooldownRemainingSec('ws:reconnect');
        const waitSec = existing > 0 ? existing : 20;
        setCooldown(
          'ws:reconnect',
          waitSec,
          `Ngắt kết nối do gửi quá nhiều tín hiệu. Vui lòng thử lại sau ${formatCooldownVi(waitSec)}.`,
        );
        state.setConnection('offline');
        state.setConnectionNote(
          `Kết nối tạm ngắt do vượt ngưỡng chống spam. Vui lòng chờ ${formatCooldownVi(waitSec)} rồi kết nối lại.`,
          false,
        );
        state.toast({
          kind: 'error',
          title: 'Tạm ngắt kết nối (chống spam)',
          body: `Vui lòng chờ ${formatCooldownVi(waitSec)} trước khi vào lại thị trấn.`,
        });
        return;
      }
      if (code === WS_CLOSE.BLOCKED) {
        sessionStore.remove(STORAGE_KEYS.RECONNECT);
        state.setConnection('offline');
        state.setConnectionNote(
          'Kết nối của bạn đang bị chặn bởi hệ thống bảo mật máy chủ. Vui lòng liên hệ quản trị viên nếu có nhầm lẫn.',
          true,
        );
        state.toast({
          kind: 'error',
          title: 'Kết nối bị chặn',
          body: 'Địa chỉ IP hoặc tài khoản của bạn đang nằm trong danh sách hạn chế.',
        });
        return;
      }
      state.setConnection('reconnecting');
      const delay = computeJitteredBackoff(0, 700, 1200);
      window.clearTimeout(this.retryTimer);
      const token = room.reconnectionToken;
      this.retryTimer = window.setTimeout(() => void this.tryReconnect(token), delay);
    });
    for (const fn of [...this.listeners]) {
      try {
        fn(room);
      } catch (err) {
        console.error('[net] room listener error', err);
      }
    }
  }

  private tryReconnect(token: string): Promise<void> {
    if (this.closedByUs || !session.get()) return Promise.resolve();
    const gen = ++this.generation;
    this.queue = this.queue.then(async () => {
      if (gen !== this.generation || this.closedByUs || !session.get()) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        this.pausedForOfflineOrHidden = true;
        useUi.getState().setConnection('reconnecting');
        useUi
          .getState()
          .setConnectionNote('Thiết bị đang mất kết nối mạng. Sẽ tự kết nối lại khi có mạng.', false);
        return;
      }
      try {
        const room = await this.client.reconnect(token);
        if (gen !== this.generation || this.closedByUs) {
          await this.leaveRoomSafely(room);
          return;
        }
        this.attach(room);
      } catch {
        if (gen === this.generation) this.scheduleRetry();
      }
    });
    return this.queue;
  }

  private scheduleRetry() {
    if (this.closedByUs || !session.get()) return;
    const ui = useUi.getState();

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.pausedForOfflineOrHidden = true;
      ui.setConnection('reconnecting');
      ui.setConnectionNote('Đang ngoại tuyến. Trò chơi sẽ tự kết nối lại khi có Internet.', false);
      return;
    }
    if (typeof document !== 'undefined' && document.hidden) {
      this.pausedForOfflineOrHidden = true;
      ui.setConnection('reconnecting');
      return;
    }

    const cooldownSec = getCooldownRemainingSec('ws:reconnect');
    if (cooldownSec > 0) {
      ui.setConnection('offline');
      ui.setConnectionNote(
        `Đang tạm nghỉ chống spam (${formatCooldownVi(cooldownSec)}). Vui lòng chờ hết đếm ngược.`,
        false,
      );
      return;
    }

    if (this.retry >= MAX_AUTO_RETRIES) {
      ui.setConnection('offline');
      ui.setConnectionNote(
        'Không thể tự động kết nối lại sau nhiều lần thử. Vui lòng kiểm tra mạng và bấm Kết nối lại.',
        false,
      );
      return;
    }

    ui.setConnection('reconnecting');
    const delay = computeJitteredBackoff(this.retry++, 1000, 30_000);
    window.clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => void this.connect(this.target), delay);
  }

  retryNow() {
    const ui = useUi.getState();
    if (ui.connectionBlocked) return;
    const cooldownSec = getCooldownRemainingSec('ws:reconnect');
    if (cooldownSec > 0) {
      ui.toast({
        kind: 'info',
        title: 'Đang chờ hết thời gian bảo vệ',
        body: `Vui lòng thử lại sau ${formatCooldownVi(cooldownSec)}.`,
      });
      return;
    }
    const now = Date.now();
    if (now - this.lastManualRetryAt < MANUAL_RETRY_DEBOUNCE_MS) return;
    this.lastManualRetryAt = now;
    window.clearTimeout(this.retryTimer);
    this.retry = 0;
    this.pausedForOfflineOrHidden = false;
    void this.connect(this.target);
  }

  goTown(from?: string, vehicle?: string) {
    useUi.getState().closeNpcDialogue();
    useUi.getState().setPanel(null);
    useUi.getState().setZone(null);
    useUi.getState().setShowroomVehicle(null);
    const current = useUi.getState().room.kind;
    const origin = from ?? (current !== 'town' ? current : undefined);
    useUi.getState().setRoom({ kind: 'town', label: 'Thị trấn' });
    return this.connect({ name: 'town', from: origin, vehicle });
  }

  /** Fresh initial entry into Town (e.g. login or returning from /admin) without stale `from` origin. */
  goTownFresh() {
    useUi.getState().closeNpcDialogue();
    useUi.getState().setPanel(null);
    useUi.getState().setZone(null);
    useUi.getState().setActivity(null);
    useUi.getState().setShowroomVehicle(null);
    useUi.getState().setRoom({ kind: 'town', label: 'Thị trấn' });
    return this.connect({ name: 'town' });
  }

  /** To one's own camp, or over to somebody else's. */
  goCave(host?: string) {
    const ownerId = host ?? useUi.getState().myUserId;
    if (!ownerId) return;
    useUi.getState().closeNpcDialogue();
    useUi.getState().setZone(null);
    useUi.getState().setPanel(null);
    useUi.getState().setRoom({ kind: 'cave', label: 'Trạm Cửa Hang Ngọc' });
    return this.connect({ name: 'cave', ownerId });
  }

  goApartment(ownerId: string, label: string) {
    useUi.getState().closeNpcDialogue();
    useUi.getState().setRoom({ kind: 'apartment', ownerId, label });
    return this.connect({ name: 'apartment', ownerId });
  }

  goMartial() {
    useUi.getState().closeNpcDialogue();
    this.send('martial:travel', {});
  }

  async goHorror(
    optsOrLabel?:
      | string
      | {
          mode?: 'solo' | 'coop';
          lobbyCode?: string;
          useParty?: boolean;
          label?: string;
        },
  ) {
    const ui = useUi.getState();
    const ownerId = ui.myUserId;
    if (!ownerId) return;
    const opts = typeof optsOrLabel === 'string' ? { label: optsOrLabel } : (optsOrLabel ?? {});
    const requestedMode = opts.mode ?? (opts.lobbyCode || opts.useParty ? 'coop' : 'solo');
    ui.closeNpcDialogue();
    ui.setPanel(null);
    ui.setActivity(null);
    ui.setZone(null);
    let ticket: {
      ok: boolean;
      ticketIssued: boolean;
      roomKey: string;
      mode: 'solo' | 'coop';
      lobbyCode: string | null;
      partyId: string | null;
    };
    try {
      ticket = await api('/horror/ticket', {
        body: {
          mode: requestedMode,
          ...(opts.lobbyCode ? { lobbyCode: opts.lobbyCode } : {}),
          ...(opts.useParty ? { useParty: true } : {}),
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể xin vé vào VietProDev Ca Đêm.';
      ui.toast({ kind: 'error', title: 'Chưa thể vào Ca Đêm', body: msg });
      return;
    }
    const label =
      opts.label ??
      (ticket.mode === 'coop'
        ? `VietProDev — Ca Đêm Co-op${ticket.lobbyCode ? ` (${ticket.lobbyCode})` : ''}`
        : 'VietProDev — Ca Đêm (3D)');
    ui.setRoom({ kind: 'horror', ownerId, label });
    return this.connect({
      name: 'horror',
      roomKey: ticket.roomKey,
      mode: ticket.mode,
      lobbyCode: ticket.lobbyCode,
      partyId: ticket.partyId,
    });
  }

  goCompany(label = 'Văn Phòng VietProDev') {
    useUi.getState().closeNpcDialogue();
    useUi.getState().setRoom({ kind: 'company', label });
    return this.connect({ name: 'company' });
  }

  goUniversity(label = 'Đại Học Công Nghệ Đồng Nai (DNTU)') {
    useUi.getState().closeNpcDialogue();
    useUi.getState().setRoom({ kind: 'university', label });
    return this.connect({ name: 'university' });
  }

  goComGa(label = 'Cơm Gà Xối Mỡ 68 Biên Hòa') {
    useUi.getState().closeNpcDialogue();
    useUi.getState().setRoom({ kind: 'comga', label });
    return this.connect({ name: 'comga' });
  }

  goBida(label = 'CLB Bida H2S Trảng Dài (Biên Hòa)') {
    useUi.getState().closeNpcDialogue();
    useUi.getState().setRoom({ kind: 'bida', label });
    return this.connect({ name: 'bida' });
  }

  goCyberNet(label = 'Cyber Game HNT Trảng Dài') {
    useUi.getState().closeNpcDialogue();
    useUi.getState().setRoom({ kind: 'cybernet', label });
    return this.connect({ name: 'cybernet' });
  }

  goFarm(
    ownerId: string,
    label = 'Trang Trại Cá Nhân',
    farmToken?: string,
    vehicle?: string,
    from?: 'town' | 'farm_valley',
  ) {
    if (farmToken) this.farmTokens.set(ownerId, farmToken);
    const ui = useUi.getState();
    ui.closeNpcDialogue();
    ui.setPanel(null);
    ui.setZone(null);
    ui.setFarmOwnerId(ownerId);
    ui.setRoom({ kind: 'farm', ownerId, label });
    return this.connect({
      name: 'farm',
      ownerId,
      farmToken: farmToken ?? this.farmTokens.get(ownerId),
      vehicle,
      from,
    });
  }

  goFarmValley(
    ownerId: string,
    label = 'Thung Lũng Hoa & Cảng Chợ Nổi',
    farmToken?: string,
    vehicle?: string,
  ) {
    if (farmToken) this.farmTokens.set(ownerId, farmToken);
    const ui = useUi.getState();
    ui.closeNpcDialogue();
    ui.setPanel(null);
    ui.setZone(null);
    ui.setFarmOwnerId(ownerId);
    ui.setRoom({ kind: 'farm_valley', ownerId, label });
    return this.connect({
      name: 'farm_valley',
      ownerId,
      farmToken: farmToken ?? this.farmTokens.get(ownerId),
      vehicle,
      from: 'farm',
    });
  }

  /** Requests server-verified portal ticket from Main Farmstead -> Flower Valley (preserves tractor mount). */
  requestFarmPortalValley() {
    if (this.room?.name === 'farm') {
      this.send('farm:portal_valley', {});
      return;
    }
    const state = useUi.getState();
    const ownerId = state.farmOwnerId || state.room.ownerId || state.myUserId;
    if (ownerId) void this.goFarmValley(ownerId);
  }

  /** Requests server-verified portal ticket from Flower Valley -> Main Farmstead East Gate. */
  requestFarmPortalMain() {
    if (this.room?.name === 'farm_valley') {
      this.send('farm:portal_main', {});
      return;
    }
    const state = useUi.getState();
    const ownerId = state.farmOwnerId || state.room.ownerId || state.myUserId;
    if (ownerId) void this.goFarm(ownerId, 'Trang Trại Cá Nhân', undefined, undefined, 'farm_valley');
  }

  goOcean(label = 'Hải Trình Biển Sâu') {
    useUi.getState().setRoom({ kind: 'ocean', label });
    return this.connect({ name: 'ocean' });
  }

  send(type: string, msg: unknown) {
    this.room?.send(type, msg);
  }

  onRoomMessage<T = unknown>(type: string, handler: (data: T) => void): () => void {
    if (!this.messageHandlers.has(type)) {
      this.messageHandlers.set(type, new Set());
    }
    const set = this.messageHandlers.get(type)!;
    const fn = handler as (data: unknown) => void;
    set.add(fn);

    if (this.room) this.subscriptions.set(fn, this.room.onMessage(type, fn));

    return () => {
      set.delete(fn);
      if (set.size === 0) this.messageHandlers.delete(type);
      this.subscriptions.get(fn)?.();
      this.subscriptions.delete(fn);
    };
  }

  /** What the room calls oneself. */
  get sessionId(): string | null {
    return this.room?.sessionId ?? null;
  }

  isConnected(): boolean {
    return Boolean(this.room);
  }

  async disconnect() {
    const gen = ++this.generation;
    globalThis.clearTimeout(this.retryTimer);
    this.closedByUs = true;
    this.pausedForOfflineOrHidden = false;
    this.retry = 0;
    this.farmTokens.clear();
    sessionStore.remove(STORAGE_KEYS.RECONNECT);
    const oldRoom = this.room;
    this.room = null;
    this.queue = this.queue.then(async () => {
      if (gen === this.generation) this.closedByUs = true;
      await this.leaveRoomSafely(oldRoom);
    });
    await this.queue;
  }
}

export const net = new Net();

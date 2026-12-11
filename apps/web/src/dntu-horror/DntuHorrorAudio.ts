import { HorrorAudioEngine, type HorrorAudioChannel, type HorrorSoundId } from '../horror/audio';

const DNTU_SFX_IDS = new Set([
  'dntu_bell_distorted',
  'dntu_pa_static',
  'dntu_mic_feedback',
  'dntu_treadmill_hum',
  'dntu_printer_whir',
  'dntu_ruler_tap',
  'dntu_pool_splash',
  'dntu_uv_hum',
  'dntu_spotlight_boom',
  'dntu_tape_play',
  'dntu_save_pen',
  'dntu_radio_static',
  'scare_shriek_violent',
  'scare_neck_snap',
  'scare_glass_slam',
  'scare_fluorescent_pop',
  'scare_locker_burst',
  'scare_ghost_call_ring',
  'scare_chant_ritual',
  'scare_sub_drop',
  'scare_mirror_sting',
  'scare_chair_crash',
]);

/**
 * Dual-bank 3D audio engine for "Học Kỳ Thứ 13 — Đêm Khóa Cổng DNTU":
 * - Reuses all 35 base VietProDev horror Ogg SFX + HRTF positional audio via `HorrorAudioEngine`.
 * - Adds 12 bespoke DNTU school-horror Ogg SFX + 12 Vietnamese Radio/PA/NPC voiceovers under
 *   `/dntu-horror/audio/<id>.ogg` with single-channel voiceover ducking & zero overlap.
 */
export class DntuHorrorAudio {
  public readonly base: HorrorAudioEngine;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<AudioBuffer | null>>();
  private activeVoice: AudioBufferSourceNode | null = null;
  private pendingVoice: { id: string; volume: number } | null = null;
  private pendingSounds: Array<{
    id: string;
    opts: { channel?: HorrorAudioChannel; volume?: number; rate?: number };
  }> = [];
  private unlocked = false;
  private muted = false;
  private volume = 0.85;
  private disposed = false;

  constructor() {
    this.base = new HorrorAudioEngine();
  }

  public async unlock(): Promise<void> {
    if (this.disposed) return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.volume;
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx?.state === 'suspended') {
      await this.ctx.resume().catch(() => undefined);
    }
    await this.base.unlockAndPreload().catch(() => undefined);
    this.unlocked = true;

    if (this.pendingVoice && !this.muted && !this.disposed) {
      const pv = this.pendingVoice;
      this.pendingVoice = null;
      void this.playCustom(pv.id, pv.volume, 1.0, true);
    }
    if (this.pendingSounds.length > 0 && !this.muted && !this.disposed) {
      const queued = this.pendingSounds.splice(0, this.pendingSounds.length);
      for (const item of queued) {
        this.playSound(item.id, item.opts);
      }
    }

    // Preload frequently used school-horror cues in background
    void Promise.all([
      this.loadCustom('vo_linh_sos'),
      this.loadCustom('dntu_bell_distorted'),
      this.loadCustom('dntu_pa_static'),
      this.loadCustom('dntu_ruler_tap'),
      this.loadCustom('dntu_save_pen'),
      this.loadCustom('dntu_uv_hum'),
    ]);
  }

  private async loadCustom(id: string): Promise<AudioBuffer | null> {
    if (this.disposed || !this.ctx) return null;
    const cached = this.buffers.get(id);
    if (cached) return cached;
    let pending = this.loading.get(id);
    if (!pending) {
      pending = (async () => {
        try {
          const res = await fetch(`/dntu-horror/audio/${id}.ogg`);
          if (!res.ok) return null;
          const arr = await res.arrayBuffer();
          if (this.disposed || !this.ctx) return null;
          const decoded = await this.ctx.decodeAudioData(arr);
          this.buffers.set(id, decoded);
          return decoded;
        } catch {
          return null;
        } finally {
          this.loading.delete(id);
        }
      })();
      this.loading.set(id, pending);
    }
    return pending;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.base.setMuted(muted);
    if (this.masterGain) {
      this.masterGain.gain.value = muted ? 0 : this.volume;
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.base.setVolume(this.volume);
    if (this.masterGain && !this.muted) {
      this.masterGain.gain.value = this.volume;
    }
  }

  public setHidingMuffled(muffled: boolean): void {
    this.base.setHidingMuffled(muffled);
  }

  public setCinemaDucked(ducked: boolean): void {
    this.base.setCinemaDucking(ducked);
  }

  public playSound(
    id: string,
    opts: { channel?: HorrorAudioChannel; volume?: number; rate?: number } = {},
  ): void {
    if (this.disposed || this.muted) return;
    if (!this.unlocked && !this.ctx) {
      if (id.startsWith('vo_')) {
        this.pendingVoice = { id, volume: opts.volume ?? 0.95 };
      } else if (this.pendingSounds.length < 6) {
        this.pendingSounds.push({ id, opts });
      }
      return;
    }
    if (DNTU_SFX_IDS.has(id) || id.startsWith('vo_')) {
      void this.playCustom(id, opts.volume ?? 0.9, opts.rate ?? 1.0, id.startsWith('vo_'));
      return;
    }
    this.base.play(id as HorrorSoundId, {
      channel: opts.channel ?? 'sfx',
      volume: opts.volume ?? 0.85,
      playbackRate: opts.rate ?? 1.0,
    });
  }

  public playVoice(voiceId: string, volume = 0.95): void {
    if (this.disposed || this.muted) return;
    if (!this.ctx) {
      this.pendingVoice = { id: voiceId, volume };
      return;
    }
    void this.playCustom(voiceId, volume, 1.0, true);
  }

  public stopVoice(): void {
    this.pendingVoice = null;
    if (this.activeVoice) {
      try {
        this.activeVoice.stop();
      } catch {
        // already stopped
      }
      this.activeVoice = null;
    }
  }

  private async playCustom(id: string, volume: number, rate: number, isVoice: boolean): Promise<void> {
    if (!this.ctx || !this.masterGain || this.disposed) return;
    const buf = await this.loadCustom(id);
    if (!buf || !this.ctx || !this.masterGain || this.disposed) return;
    if (isVoice) this.stopVoice();
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(this.masterGain);
    if (isVoice) {
      this.activeVoice = src;
      src.onended = () => {
        if (this.activeVoice === src) this.activeVoice = null;
      };
    }
    src.start(0);
  }

  public setLoop(
    key: string,
    id: HorrorSoundId,
    active: boolean,
    opts: { channel?: HorrorAudioChannel; volume?: number } = {},
  ): void {
    this.base.setLoop(key, id, opts.channel ?? 'ambient', active ? (opts.volume ?? 0.4) : 0);
  }

  public dispose(): void {
    this.disposed = true;
    this.stopVoice();
    this.base.dispose();
    this.buffers.clear();
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}

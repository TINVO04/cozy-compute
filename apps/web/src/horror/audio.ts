export type HorrorSoundId =
  | 'ambient_building'
  | 'ambient_chase'
  | 'ambient_rain'
  | 'heartbeat_slow'
  | 'heartbeat_fast'
  | 'breath_eerie'
  | 'monster_breath'
  | 'monster_spot'
  | 'monster_growl'
  | 'jumpscare_1'
  | 'jumpscare_2'
  | 'jumpscare_3'
  | 'stinger_unease'
  | 'door_open'
  | 'door_close'
  | 'door_locked'
  | 'door_unlock'
  | 'locker_metal'
  | 'pickup_keys'
  | 'switch_click'
  | 'footstep_soft'
  | 'footstep_heavy'
  | 'typing_phantom'
  | 'phone_ring'
  | 'keypad_beep'
  | 'door_bang'
  | 'door_bolt'
  | 'compass_alarm'
  | 'red_surge'
  | 'ghost_laugh'
  | 'ghost_sob'
  | 'ghost_wail'
  | 'ghost_peace'
  | 'seal_ritual'
  | 'uncle_ba_chuckle';

export type HorrorAudioChannel = 'ambient' | 'sfx' | 'footsteps' | 'monster' | 'ui';

const ALL_SOUNDS: readonly HorrorSoundId[] = [
  'ambient_building',
  'ambient_chase',
  'ambient_rain',
  'heartbeat_slow',
  'heartbeat_fast',
  'breath_eerie',
  'monster_breath',
  'monster_spot',
  'monster_growl',
  'jumpscare_1',
  'jumpscare_2',
  'jumpscare_3',
  'stinger_unease',
  'door_open',
  'door_close',
  'door_locked',
  'door_unlock',
  'locker_metal',
  'pickup_keys',
  'switch_click',
  'footstep_soft',
  'footstep_heavy',
  'typing_phantom',
  'phone_ring',
  'keypad_beep',
  'door_bang',
  'door_bolt',
  'compass_alarm',
  'red_surge',
  'ghost_laugh',
  'ghost_sob',
  'ghost_wail',
  'ghost_peace',
  'seal_ritual',
  'uncle_ba_chuckle',
];

interface LoopHandle {
  source: AudioBufferSourceNode;
  gain: GainNode;
  panner?: PannerNode;
}

/**
 * 3D Positional Web Audio Engine for VietProDev "Ca Đêm" (Section 12).
 * - Unlocks strictly AFTER explicit user confirmation on the warning screen.
 * - Uses HRTF `PannerNode` for accurate 3D monster/scare localization.
 * - Applies dynamic lowpass muffling when hidden inside a locker or when sound is occluded by walls/floors.
 * - Separates 5 mixer channels and respects global game mute + pause menu volume.
 */
export class HorrorAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muffleFilter: BiquadFilterNode | null = null;
  private channels = new Map<HorrorAudioChannel, GainNode>();
  private buffers = new Map<HorrorSoundId, AudioBuffer>();
  private loadingPromise: Promise<void> | null = null;
  private loops = new Map<string, LoopHandle>();

  private masterVolume = 0.85;
  private muted = false;
  private cinemaDucked = false;
  private hidingMuffled = false;
  private disposed = false;

  private static readonly CHANNEL_DEFAULTS: Record<HorrorAudioChannel, number> = {
    ambient: 0.42,
    sfx: 0.85,
    footsteps: 0.65,
    monster: 0.95,
    ui: 0.7,
  };

  /** Must be called inside a user gesture handler (e.g. clicking "Bắt đầu Ca Đêm"). */
  public async unlockAndPreload(): Promise<void> {
    if (this.disposed) return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.muffleFilter = this.ctx.createBiquadFilter();
      this.muffleFilter.type = 'lowpass';
      this.muffleFilter.frequency.value = 18_000;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;

      this.muffleFilter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      for (const [ch, vol] of Object.entries(HorrorAudioEngine.CHANNEL_DEFAULTS) as Array<
        [HorrorAudioChannel, number]
      >) {
        const g = this.ctx.createGain();
        g.gain.value = vol;
        g.connect(this.muffleFilter);
        this.channels.set(ch, g);
      }
      this.syncChannelDucking();
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume().catch(() => undefined);
    }

    if (!this.loadingPromise) {
      this.loadingPromise = this.preloadAll();
    }
    await this.loadingPromise;
  }

  private async preloadAll(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;
    await Promise.all(
      ALL_SOUNDS.map(async (id) => {
        try {
          const res = await fetch(`/horror/audio/${id}.ogg`);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arr);
          if (!this.disposed) this.buffers.set(id, decoded);
        } catch {
          // Graceful degradation if individual file fails decode in headless browser
        }
      }),
    );
  }

  public setVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    this.syncMasterGain();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncMasterGain();
  }

  public setCinemaDucking(ducked: boolean): void {
    this.cinemaDucked = ducked;
    this.syncMasterGain();
    this.syncChannelDucking();
  }

  public setHidingMuffled(muffled: boolean): void {
    this.hidingMuffled = muffled;
    if (!this.ctx || !this.muffleFilter) return;
    const targetHz = muffled ? 780 : 18_000;
    this.muffleFilter.frequency.setTargetAtTime(targetHz, this.ctx.currentTime, 0.12);
  }

  private syncMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0 : this.masterVolume;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.18);
  }

  private syncChannelDucking(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const ambientGain = this.channels.get('ambient');
    if (ambientGain) {
      const target = this.cinemaDucked ? 0.1 : HorrorAudioEngine.CHANNEL_DEFAULTS.ambient;
      ambientGain.gain.setTargetAtTime(target, now, 0.16);
    }
    const footstepsGain = this.channels.get('footsteps');
    if (footstepsGain) {
      const target = this.cinemaDucked ? 0.15 : HorrorAudioEngine.CHANNEL_DEFAULTS.footsteps;
      footstepsGain.gain.setTargetAtTime(target, now, 0.16);
    }
    const monsterGain = this.channels.get('monster');
    if (monsterGain) {
      const target = this.cinemaDucked ? 0.35 : HorrorAudioEngine.CHANNEL_DEFAULTS.monster;
      monsterGain.gain.setTargetAtTime(target, now, 0.16);
    }
  }

  /** Updates the Web Audio 3D listener to match the Three.js first-person camera. */
  public updateListener(x: number, y: number, z: number, yaw: number, pitch: number): void {
    if (!this.ctx) return;
    const listener = this.ctx.listener;
    const now = this.ctx.currentTime;
    const fx = -Math.cos(pitch) * Math.sin(yaw);
    const fy = Math.sin(pitch);
    const fz = -Math.cos(pitch) * Math.cos(yaw);

    if (listener.positionX) {
      listener.positionX.setValueAtTime(x, now);
      listener.positionY.setValueAtTime(y, now);
      listener.positionZ.setValueAtTime(z, now);
      listener.forwardX.setValueAtTime(fx, now);
      listener.forwardY.setValueAtTime(fy, now);
      listener.forwardZ.setValueAtTime(fz, now);
      listener.upX.setValueAtTime(0, now);
      listener.upY.setValueAtTime(1, now);
      listener.upZ.setValueAtTime(0, now);
    } else if (typeof listener.setPosition === 'function') {
      listener.setPosition(x, y, z);
      listener.setOrientation(fx, fy, fz, 0, 1, 0);
    }
  }

  /** Plays a one-shot 2D or 3D positional CC0 sound with optional wall occlusion muffling. */
  public play(
    id: HorrorSoundId,
    opts: {
      channel?: HorrorAudioChannel;
      volume?: number;
      playbackRate?: number;
      pos?: { x: number; y: number; z: number };
      occluded?: boolean;
    } = {},
  ): void {
    if (!this.ctx || this.disposed || this.muted) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    const buf = this.buffers.get(id);
    const ch = this.channels.get(opts.channel ?? 'sfx') ?? this.masterGain;
    if (!buf) {
      // Lightweight Web Audio synth fallback for browsers (e.g. older iOS Safari) that cannot decode .ogg buffers
      if (!ch) return;
      try {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const isScare = id.startsWith('jumpscare') || id === 'monster_spot' || id === 'red_surge';
        const isDoor = id.startsWith('door_') || id === 'locker_metal';
        const isBeat = id.startsWith('heartbeat') || id.startsWith('footstep');
        osc.type = isScare ? 'sawtooth' : isDoor ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(
          isScare ? 420 : isDoor ? 140 : isBeat ? 78 : id === 'keypad_beep' ? 880 : 320,
          now,
        );
        if (isScare) osc.frequency.exponentialRampToValueAtTime(95, now + 0.35);
        const dur = isScare ? 0.36 : isDoor ? 0.16 : isBeat ? 0.08 : 0.12;
        const vol = (opts.volume ?? 0.65) * (isScare ? 0.28 : 0.14);
        gain.gain.setValueAtTime(vol, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        osc.connect(gain).connect(ch);
        osc.start(now);
        osc.stop(now + dur);
      } catch {
        // Ignore synth fallback errors
      }
      return;
    }
    if (!ch) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    if (opts.playbackRate) src.playbackRate.value = opts.playbackRate;

    const gain = this.ctx.createGain();
    gain.gain.value = (opts.volume ?? 1) * (opts.occluded ? 0.42 : 1);

    let lastNode: AudioNode = src;
    if (opts.occluded && !this.hidingMuffled) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 620;
      lastNode.connect(lp);
      lastNode = lp;
    }

    if (opts.pos) {
      const panner = this.ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 1.6;
      panner.maxDistance = 24;
      panner.rolloffFactor = 1.45;
      panner.positionX.setValueAtTime(opts.pos.x, this.ctx.currentTime);
      panner.positionY.setValueAtTime(opts.pos.y, this.ctx.currentTime);
      panner.positionZ.setValueAtTime(opts.pos.z, this.ctx.currentTime);
      lastNode.connect(panner);
      lastNode = panner;
    }

    lastNode.connect(gain);
    gain.connect(ch);
    src.start();
  }

  /** Ensures a named looping bed (building drone, rain, chase music, heartbeat, phone ring) is playing at target gain. */
  public setLoop(
    key: string,
    id: HorrorSoundId,
    channel: HorrorAudioChannel,
    targetGain: number,
    pos?: { x: number; y: number; z: number },
  ): void {
    if (!this.ctx || this.disposed) return;
    const existing = this.loops.get(key);
    const clamped = Math.max(0, Math.min(1.5, targetGain));

    if (!existing) {
      if (clamped <= 0.005) return;
      const buf = this.buffers.get(id);
      if (!buf) return;
      const ch = this.channels.get(channel) ?? this.masterGain;
      if (!ch) return;

      const source = this.ctx.createBufferSource();
      source.buffer = buf;
      source.loop = true;

      const gain = this.ctx.createGain();
      gain.gain.value = 0.0001;
      gain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.25);

      let panner: PannerNode | undefined;
      if (pos) {
        panner = this.ctx.createPanner();
        panner.panningModel = 'HRTF';
        panner.distanceModel = 'inverse';
        panner.refDistance = 1.8;
        panner.maxDistance = 18;
        panner.rolloffFactor = 1.5;
        panner.positionX.setValueAtTime(pos.x, this.ctx.currentTime);
        panner.positionY.setValueAtTime(pos.y, this.ctx.currentTime);
        panner.positionZ.setValueAtTime(pos.z, this.ctx.currentTime);
        source.connect(panner);
        panner.connect(gain);
      } else {
        source.connect(gain);
      }
      gain.connect(ch);
      source.start();
      this.loops.set(key, { source, gain, panner });
      return;
    }

    existing.gain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.22);
    if (existing.panner && pos) {
      existing.panner.positionX.setValueAtTime(pos.x, this.ctx.currentTime);
      existing.panner.positionY.setValueAtTime(pos.y, this.ctx.currentTime);
      existing.panner.positionZ.setValueAtTime(pos.z, this.ctx.currentTime);
    }
  }

  /** Synthesizes a subtle 60Hz fluorescent / server rack hum bed via oscillator (lightweight fallback complement). */
  public playJumpscareVariant(index: number): void {
    const variants: HorrorSoundId[] = ['jumpscare_1', 'jumpscare_2', 'jumpscare_3'];
    const id = variants[Math.abs(index) % variants.length] ?? 'jumpscare_1';
    this.play(id, { channel: 'monster', volume: 1.0 });
  }

  public dispose(): void {
    this.disposed = true;
    for (const h of this.loops.values()) {
      try {
        h.source.stop();
        h.source.disconnect();
        h.gain.disconnect();
        h.panner?.disconnect();
      } catch {
        /* ignore */
      }
    }
    this.loops.clear();
    this.buffers.clear();
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}

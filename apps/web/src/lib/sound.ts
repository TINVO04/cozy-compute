import { useUi } from './store';

let ctx: AudioContext | null = null;
let audioUnlockBound = false;

export function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  ctx ??= new AudioCtx();
  return ctx;
}

/**
 * Unlocks Web Audio on strict mobile browsers (iOS Safari / Android Chrome) on the first
 * user gesture and cleanly suspends/resumes when backgrounding the app.
 */
export function initMobileAudioUnlock(): void {
  if (audioUnlockBound || typeof window === 'undefined') return;
  audioUnlockBound = true;

  // Finding the speakers can hold the page up for half a second. Better while it loads than at the first key press.
  window.setTimeout(() => {
    if (useUi.getState().muted) return;
    try {
      getOrCreateAudioContext();
    } catch {
      // Audio is optional
    }
  }, 0);

  const unlock = () => {
    try {
      const audio = getOrCreateAudioContext();
      if (!audio) return;
      if (audio.state === 'suspended') {
        void audio.resume().catch(() => undefined);
      }
      // Play a 1-sample silent buffer once so iOS Safari switches the audio session active.
      const buf = audio.createBuffer(1, 1, 22050);
      const src = audio.createBufferSource();
      src.buffer = buf;
      src.connect(audio.destination);
      src.start(0);
    } catch {
      // Audio is optional
    }
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('touchstart', unlock, true);
    window.removeEventListener('keydown', unlock, true);
  };

  window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  window.addEventListener('touchstart', unlock, { capture: true, passive: true });
  window.addEventListener('keydown', unlock, { capture: true, passive: true });

  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) {
      if (ctx.state === 'running') void ctx.suspend().catch(() => undefined);
    } else if (!useUi.getState().muted && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
  });
}

export type Cue =
  | 'cave_swing'
  | 'cave_hit'
  | 'whip_crack'
  | 'vanish'
  | 'cave_hurt'
  | 'cave_mine'
  | 'cave_loot'
  | 'cave_defeat'
  | 'cave_telegraph'
  | 'cave_counter'
  | 'cave_decoy'
  | 'cave_blink'
  | 'cave_orb'
  | 'cave_nova'
  | 'cave_charge'
  | 'cave_combo3'
  | 'cave_boss_roar'
  | 'cave_urn'
  | 'cave_bloom'
  | 'cave_spikes'
  | 'cave_wrath'
  | 'cave_solved'
  | 'cave_wrong'
  | 'cave_stone'
  | 'cave_flame'
  | 'cave_lash'
  | 'coin'
  | 'click'
  | 'error'
  | 'splash'
  | 'bite'
  | 'duck'
  | 'pop'
  | 'nibble'
  | 'reel'
  | 'bida_hit'
  | 'bida_cushion'
  | 'bida_pocket'
  | 'bida_win'
  | 'bida_cue_strike'
  | 'bida_chalk'
  | 'bida_carom_tick'
  | 'bida_foul'
  | 'bida_place'
  | 'cyber_shot'
  | 'cyber_headshot'
  | 'cyber_slash'
  | 'cyber_dash'
  | 'cyber_windwall'
  | 'cyber_ult'
  | 'cyber_victory'
  | 'cyber_order'
  | 'cyber_sniper'
  | 'cyber_reload'
  | 'cyber_hitmarker'
  | 'cyber_gold'
  | 'cyber_kill_streak'
  | 'cyber_keyclick'
  | 'val_vandal'
  | 'val_phantom'
  | 'val_sheriff'
  | 'val_spectre'
  | 'val_knife'
  | 'val_smoke'
  | 'val_flash_pop'
  | 'val_paranoia'
  | 'val_molly'
  | 'val_recon_ping'
  | 'val_shock_blast'
  | 'val_ice_wall'
  | 'val_ice_break'
  | 'val_heal'
  | 'val_tp'
  | 'val_barrier_drop'
  | 'val_spike_beep'
  | 'val_spike_plant'
  | 'val_spike_defuse'
  | 'val_buy'
  | 'farm_water'
  | 'farm_harvest'
  | 'farm_plant'
  | 'farm_till'
  | 'farm_fertilize'
  | 'farm_pet'
  | 'farm_animal_collect'
  | 'farm_artisan_start'
  | 'farm_artisan_done'
  | 'farm_order_complete'
  | 'farm_unlock'
  | 'farm_level_up'
  | 'farm_tractor_start'
  | 'farm_tractor_sweep'
  | 'farm_helper_sync'
  | 'farm_boat_horn'
  | 'farm_portal_warp'
  | 'thunder'
  | 'toilet_flush'
  | 'wind_gust'
  | 'santa_bells'
  | 'christmas_chime';

interface SimpleCue {
  f: number[];
  d: number;
  type: OscillatorType;
  vol: number;
}

interface LayeredTone {
  f: number;
  to?: number;
  d: number;
  type: OscillatorType;
  vol: number;
  at?: number;
}

interface NoiseLayer {
  d: number;
  vol: number;
  at?: number;
  filter?: BiquadFilterType;
  freq?: number;
  q?: number;
}

type CueSpec = SimpleCue | { tones?: LayeredTone[]; noise?: NoiseLayer[] };

let cachedNoiseBuf: AudioBuffer | null = null;

function getNoiseBuffer(audio: AudioContext): AudioBuffer {
  if (cachedNoiseBuf && cachedNoiseBuf.sampleRate === audio.sampleRate) {
    return cachedNoiseBuf;
  }
  const len = Math.max(1, Math.floor(audio.sampleRate * 0.25));
  const buf = audio.createBuffer(1, len, audio.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  cachedNoiseBuf = buf;
  return buf;
}

const CUES: Record<Cue, CueSpec> = {
  cave_swing: { f: [390, 230, 120], d: 0.025, type: 'triangle', vol: 0.045 },
  cave_hit: { f: [140, 65, 95], d: 0.035, type: 'triangle', vol: 0.075 },
  whip_crack: {
    noise: [
      { d: 0.028, vol: 0.11, at: 0, filter: 'highpass', freq: 2600 },
      { d: 0.07, vol: 0.03, at: 0.012, filter: 'bandpass', freq: 1500, q: 0.8 },
    ],
    tones: [{ f: 1900, to: 210, d: 0.03, type: 'square', vol: 0.03, at: 0 }],
  },
  vanish: {
    noise: [{ d: 0.22, vol: 0.05, at: 0, filter: 'lowpass', freq: 700 }],
    tones: [{ f: 420, to: 70, d: 0.24, type: 'sine', vol: 0.055, at: 0 }],
  },
  cave_hurt: { f: [185, 90], d: 0.07, type: 'sine', vol: 0.06 },
  cave_mine: { f: [1450, 850, 410], d: 0.025, type: 'sine', vol: 0.045 },
  cave_loot: { f: [784, 1175, 1568], d: 0.06, type: 'sine', vol: 0.04 },
  cave_defeat: { f: [220, 155, 82], d: 0.055, type: 'triangle', vol: 0.05 },
  cave_telegraph: { f: [520, 740], d: 0.045, type: 'triangle', vol: 0.032 },
  // Kim Chung Tráo Phản Chấn: crisp resonant golden bell clang + rising harmonic shimmer
  cave_counter: {
    tones: [
      { f: 784, to: 792, d: 0.24, type: 'triangle', vol: 0.065, at: 0 },
      { f: 2164, to: 2110, d: 0.16, type: 'sine', vol: 0.032, at: 0 },
      { f: 1047, d: 0.11, type: 'sine', vol: 0.044, at: 0.042 },
      { f: 1568, d: 0.15, type: 'sine', vol: 0.04, at: 0.088 },
      { f: 2093, d: 0.19, type: 'triangle', vol: 0.03, at: 0.135 },
    ],
  },
  // Ảnh Bộ Phân Thân: shadowy whoosh + crisp arcane snap-pop
  cave_decoy: {
    tones: [
      { f: 290, to: 92, d: 0.11, type: 'triangle', vol: 0.055, at: 0 },
      { f: 145, to: 68, d: 0.12, type: 'sine', vol: 0.045, at: 0.01 },
      { f: 920, to: 1480, d: 0.045, type: 'square', vol: 0.04, at: 0.062 },
      { f: 622, to: 466, d: 0.095, type: 'sine', vol: 0.03, at: 0.088 },
    ],
  },
  // Ethereal phase-shift sweep (Wraith / Boss / Ảnh Bộ teleport)
  cave_blink: {
    tones: [
      { f: 340, to: 1240, d: 0.085, type: 'sine', vol: 0.046, at: 0 },
      { f: 680, to: 1560, d: 0.08, type: 'triangle', vol: 0.028, at: 0.015 },
      { f: 1175, to: 587, d: 0.09, type: 'sine', vol: 0.034, at: 0.072 },
    ],
  },
  // Mystic energy launch chirp (orb_fan / spirit blades)
  cave_orb: {
    tones: [
      { f: 520, to: 1140, d: 0.055, type: 'sine', vol: 0.044, at: 0 },
      { f: 1320, to: 880, d: 0.055, type: 'triangle', vol: 0.03, at: 0.034 },
    ],
  },
  // Deep resonant bass bloom + crystalline chime (ring_nova / ultimate cast)
  cave_nova: {
    tones: [
      { f: 130, to: 52, d: 0.28, type: 'sine', vol: 0.075, at: 0 },
      { f: 260, to: 130, d: 0.22, type: 'triangle', vol: 0.045, at: 0.01 },
      { f: 1047, d: 0.16, type: 'sine', vol: 0.038, at: 0.03 },
      { f: 1319, d: 0.18, type: 'sine', vol: 0.034, at: 0.065 },
      { f: 2093, d: 0.21, type: 'sine', vol: 0.028, at: 0.1 },
    ],
  },
  // Heavy rumbling rush whoosh (dash_strike / charge)
  cave_charge: {
    tones: [
      { f: 95, to: 175, d: 0.12, type: 'sawtooth', vol: 0.046, at: 0 },
      { f: 340, to: 110, d: 0.15, type: 'triangle', vol: 0.06, at: 0.038 },
      { f: 140, to: 55, d: 0.11, type: 'sine', vol: 0.064, at: 0.105 },
    ],
  },
  // Weighty blade cleave ring + sharp crack (Basic Hit #3 finisher)
  cave_combo3: {
    tones: [
      { f: 640, to: 190, d: 0.055, type: 'sawtooth', vol: 0.062, at: 0 },
      { f: 210, to: 78, d: 0.1, type: 'triangle', vol: 0.075, at: 0.015 },
      { f: 1480, to: 1397, d: 0.17, type: 'sine', vol: 0.04, at: 0.024 },
    ],
  },
  // Ominous low dramatic chord on Boss Phase 2/3 shift
  cave_boss_roar: {
    tones: [
      { f: 73, to: 69, d: 0.42, type: 'sawtooth', vol: 0.064, at: 0 },
      { f: 110, to: 98, d: 0.38, type: 'triangle', vol: 0.052, at: 0.02 },
      { f: 155, to: 138, d: 0.34, type: 'sawtooth', vol: 0.04, at: 0.04 },
      { f: 175, to: 146, d: 0.36, type: 'sine', vol: 0.045, at: 0.06 },
      { f: 311, to: 233, d: 0.32, type: 'triangle', vol: 0.036, at: 0.1 },
    ],
  },
  // An old jar in pieces: a dull knock, then shards.
  cave_urn: {
    tones: [
      { f: 310, to: 150, d: 0.06, type: 'triangle', vol: 0.07, at: 0 },
      { f: 2350, d: 0.05, type: 'sine', vol: 0.024, at: 0.03 },
      { f: 3120, d: 0.04, type: 'sine', vol: 0.02, at: 0.075 },
    ],
    noise: [
      { d: 0.05, vol: 0.06, at: 0, filter: 'bandpass', freq: 1700, q: 0.8 },
      { d: 0.09, vol: 0.03, at: 0.045, filter: 'highpass', freq: 4200 },
    ],
  },
  cave_bloom: {
    tones: [
      { f: 523, to: 659, d: 0.2, type: 'sine', vol: 0.045, at: 0 },
      { f: 784, d: 0.26, type: 'sine', vol: 0.04, at: 0.09 },
      { f: 1047, d: 0.34, type: 'sine', vol: 0.032, at: 0.18 },
    ],
  },
  // Iron out of the floor.
  cave_spikes: {
    tones: [
      { f: 1720, to: 2480, d: 0.05, type: 'sawtooth', vol: 0.03, at: 0 },
      { f: 210, to: 90, d: 0.1, type: 'triangle', vol: 0.07, at: 0.02 },
    ],
    noise: [{ d: 0.07, vol: 0.06, at: 0, filter: 'highpass', freq: 3000 }],
  },
  // The whole hall is struck.
  cave_wrath: {
    tones: [
      { f: 96, to: 30, d: 0.9, type: 'sine', vol: 0.16, at: 0 },
      { f: 180, to: 48, d: 0.5, type: 'triangle', vol: 0.08, at: 0 },
      { f: 392, to: 196, d: 0.7, type: 'sine', vol: 0.03, at: 0.05 },
    ],
    noise: [
      { d: 0.24, vol: 0.11, at: 0, filter: 'lowpass', freq: 520 },
      { d: 0.24, vol: 0.05, at: 0.12, filter: 'bandpass', freq: 900, q: 0.6 },
    ],
  },
  cave_solved: {
    tones: [
      { f: 587, d: 0.5, type: 'sine', vol: 0.05, at: 0 },
      { f: 880, d: 0.5, type: 'sine', vol: 0.048, at: 0.11 },
      { f: 1175, d: 0.6, type: 'sine', vol: 0.045, at: 0.22 },
      { f: 1760, d: 0.9, type: 'sine', vol: 0.035, at: 0.36 },
    ],
  },
  cave_wrong: {
    tones: [
      { f: 233, to: 220, d: 0.24, type: 'triangle', vol: 0.06, at: 0 },
      { f: 247, to: 208, d: 0.26, type: 'triangle', vol: 0.05, at: 0.02 },
    ],
  },
  // A stone that sings: struck like a bell, tuned by `pitch`.
  cave_stone: {
    tones: [
      { f: 440, d: 0.7, type: 'sine', vol: 0.07, at: 0 },
      { f: 1214, d: 0.3, type: 'sine', vol: 0.02, at: 0 },
      { f: 880, d: 0.4, type: 'triangle', vol: 0.014, at: 0 },
    ],
  },
  cave_flame: {
    tones: [{ f: 150, to: 260, d: 0.18, type: 'triangle', vol: 0.04, at: 0 }],
    noise: [
      { d: 0.24, vol: 0.06, at: 0, filter: 'bandpass', freq: 900, q: 0.7 },
      { d: 0.2, vol: 0.03, at: 0.05, filter: 'highpass', freq: 2600 },
    ],
  },
  // A lash of light or wind in a secret technique.
  cave_lash: {
    tones: [{ f: 760, to: 170, d: 0.12, type: 'triangle', vol: 0.05, at: 0 }],
    noise: [{ d: 0.13, vol: 0.055, at: 0, filter: 'bandpass', freq: 2100, q: 0.9 }],
  },
  coin: { f: [988, 1319], d: 0.08, type: 'square', vol: 0.05 },
  click: { f: [660], d: 0.03, type: 'triangle', vol: 0.05 },
  error: { f: [220, 180], d: 0.1, type: 'sawtooth', vol: 0.04 },
  splash: { f: [320, 240, 180], d: 0.06, type: 'triangle', vol: 0.05 },
  nibble: { f: [440, 360], d: 0.04, type: 'triangle', vol: 0.04 },
  bite: { f: [880, 880], d: 0.06, type: 'square', vol: 0.06 },
  duck: { f: [740, 988, 1175], d: 0.06, type: 'square', vol: 0.05 },
  pop: { f: [523, 784], d: 0.05, type: 'triangle', vol: 0.05 },
  reel: { f: [520, 680], d: 0.04, type: 'triangle', vol: 0.05 },
  // Pro Aramith phenolic ivory ball-ball clack (2.6kHz + 1.35kHz resonant click + crisp transient)
  bida_hit: {
    tones: [
      { f: 2600, to: 2340, d: 0.026, type: 'sine', vol: 0.068, at: 0 },
      { f: 1350, to: 1120, d: 0.034, type: 'triangle', vol: 0.056, at: 0 },
      { f: 4120, to: 3650, d: 0.014, type: 'sine', vol: 0.026, at: 0 },
    ],
    noise: [{ d: 0.013, vol: 0.072, filter: 'bandpass', freq: 2800, q: 2.2, at: 0 }],
  },
  // Warm low rubber rail thump (155Hz -> 72Hz soft sine + muffled cushion impulse)
  bida_cushion: {
    tones: [
      { f: 155, to: 72, d: 0.088, type: 'sine', vol: 0.075, at: 0 },
      { f: 235, to: 105, d: 0.054, type: 'triangle', vol: 0.032, at: 0.004 },
    ],
    noise: [{ d: 0.032, vol: 0.052, filter: 'lowpass', freq: 360, q: 1.0, at: 0 }],
  },
  // Deep wooden pocket drop + leather net double-tap rattle (310Hz -> 180Hz)
  bida_pocket: {
    tones: [
      { f: 310, to: 180, d: 0.075, type: 'sine', vol: 0.074, at: 0 },
      { f: 148, to: 92, d: 0.082, type: 'triangle', vol: 0.05, at: 0.008 },
      { f: 245, to: 155, d: 0.065, type: 'sine', vol: 0.054, at: 0.082 },
      { f: 195, to: 122, d: 0.056, type: 'triangle', vol: 0.036, at: 0.142 },
    ],
    noise: [{ d: 0.055, vol: 0.036, filter: 'bandpass', freq: 520, q: 1.4, at: 0.072 }],
  },
  // Warm championship brass chord flourish (zero harsh square wave)
  bida_win: {
    tones: [
      { f: 392, d: 0.36, type: 'triangle', vol: 0.036, at: 0 },
      { f: 523, d: 0.24, type: 'triangle', vol: 0.054, at: 0 },
      { f: 659, d: 0.24, type: 'triangle', vol: 0.054, at: 0.09 },
      { f: 784, d: 0.28, type: 'triangle', vol: 0.058, at: 0.18 },
      { f: 1047, d: 0.42, type: 'sine', vol: 0.062, at: 0.27 },
      { f: 1047, d: 0.38, type: 'triangle', vol: 0.034, at: 0.27 },
      { f: 1568, d: 0.36, type: 'sine', vol: 0.024, at: 0.31 },
    ],
  },
  // Crisp leather cue-tip strike thock (580Hz -> 210Hz woody punch)
  bida_cue_strike: {
    tones: [
      { f: 580, to: 210, d: 0.044, type: 'triangle', vol: 0.072, at: 0 },
      { f: 290, to: 125, d: 0.054, type: 'sine', vol: 0.062, at: 0 },
      { f: 1420, to: 680, d: 0.016, type: 'sine', vol: 0.03, at: 0 },
    ],
    noise: [{ d: 0.018, vol: 0.056, filter: 'bandpass', freq: 1400, q: 1.6, at: 0 }],
  },
  // Quick crisp Kamui blue chalk brush hiss (~0.08s high-pass filtered)
  bida_chalk: {
    noise: [
      { d: 0.045, vol: 0.054, filter: 'highpass', freq: 3600, q: 1.2, at: 0 },
      { d: 0.04, vol: 0.044, filter: 'bandpass', freq: 5200, q: 1.8, at: 0.038 },
    ],
  },
  // Bright ascending glass-chime ping for Carom 3-cushion contact (1 -> 2 -> 3)
  bida_carom_tick: {
    tones: [
      { f: 1175, to: 1568, d: 0.068, type: 'sine', vol: 0.048, at: 0 },
      { f: 2349, to: 2637, d: 0.095, type: 'sine', vol: 0.032, at: 0.022 },
      { f: 3136, d: 0.11, type: 'sine', vol: 0.018, at: 0.046 },
    ],
  },
  // Authoritative referee low double-buzz on scratch / foul
  bida_foul: {
    tones: [
      { f: 165, to: 150, d: 0.11, type: 'sawtooth', vol: 0.04, at: 0 },
      { f: 110, d: 0.11, type: 'triangle', vol: 0.046, at: 0 },
      { f: 138, to: 120, d: 0.15, type: 'sawtooth', vol: 0.044, at: 0.145 },
      { f: 92, d: 0.15, type: 'triangle', vol: 0.05, at: 0.145 },
    ],
  },
  // Soft felt ball-placement thump (ball-in-hand)
  bida_place: {
    tones: [{ f: 190, to: 95, d: 0.056, type: 'sine', vol: 0.056, at: 0 }],
    noise: [{ d: 0.026, vol: 0.032, filter: 'lowpass', freq: 500, q: 0.8, at: 0 }],
  },
  // Punchy Vandal rifle shot: bandpass muzzle crack + deep chest body punch + mechanical bolt click
  cyber_shot: {
    tones: [
      { f: 215, to: 48, d: 0.085, type: 'triangle', vol: 0.085, at: 0 },
      { f: 118, to: 38, d: 0.095, type: 'sine', vol: 0.08, at: 0 },
      { f: 1720, to: 920, d: 0.022, type: 'triangle', vol: 0.032, at: 0.034 },
    ],
    noise: [
      { d: 0.048, vol: 0.09, filter: 'bandpass', freq: 1850, q: 1.1, at: 0 },
      { d: 0.018, vol: 0.068, filter: 'highpass', freq: 3400, q: 0.9, at: 0 },
      { d: 0.018, vol: 0.04, filter: 'bandpass', freq: 4300, q: 2.6, at: 0.036 },
    ],
  },
  // Iconic crisp tactical FPS headshot dink + ascending harmonic bell chime
  cyber_headshot: {
    tones: [
      { f: 2489, to: 2349, d: 0.064, type: 'triangle', vol: 0.068, at: 0 },
      { f: 4186, to: 3951, d: 0.048, type: 'sine', vol: 0.042, at: 0 },
      { f: 1175, d: 0.135, type: 'sine', vol: 0.052, at: 0.03 },
      { f: 1760, d: 0.175, type: 'sine', vol: 0.05, at: 0.068 },
      { f: 2637, d: 0.21, type: 'sine', vol: 0.034, at: 0.105 },
    ],
    noise: [{ d: 0.024, vol: 0.072, filter: 'bandpass', freq: 3850, q: 2.5, at: 0 }],
  },
  // Razor blade cleave: highpass air whoosh + singing steel resonance
  cyber_slash: {
    tones: [
      { f: 1480, to: 420, d: 0.074, type: 'triangle', vol: 0.052, at: 0 },
      { f: 2860, to: 2520, d: 0.125, type: 'sine', vol: 0.032, at: 0.014 },
      { f: 360, to: 138, d: 0.068, type: 'sine', vol: 0.042, at: 0 },
    ],
    noise: [
      { d: 0.082, vol: 0.064, filter: 'highpass', freq: 2650, q: 1.3, at: 0 },
      { d: 0.068, vol: 0.048, filter: 'bandpass', freq: 1450, q: 1.8, at: 0.012 },
    ],
  },
  // Quick aerodynamic wind-rush dash swoosh
  cyber_dash: {
    tones: [
      { f: 260, to: 760, d: 0.084, type: 'sine', vol: 0.048, at: 0 },
      { f: 520, to: 1180, d: 0.074, type: 'triangle', vol: 0.026, at: 0.016 },
    ],
    noise: [
      { d: 0.105, vol: 0.058, filter: 'bandpass', freq: 1920, q: 1.2, at: 0 },
      { d: 0.085, vol: 0.034, filter: 'highpass', freq: 3150, q: 1.0, at: 0.042 },
    ],
  },
  // Sweeping Yasuo wind barrier + resonant harmonic shimmer chord
  cyber_windwall: {
    tones: [
      { f: 185, to: 330, d: 0.19, type: 'triangle', vol: 0.048, at: 0 },
      { f: 587, to: 622, d: 0.23, type: 'sine', vol: 0.036, at: 0.028 },
      { f: 880, to: 932, d: 0.24, type: 'sine', vol: 0.032, at: 0.054 },
      { f: 1319, to: 1397, d: 0.25, type: 'triangle', vol: 0.022, at: 0.078 },
    ],
    noise: [
      { d: 0.18, vol: 0.06, filter: 'bandpass', freq: 980, q: 1.4, at: 0 },
      { d: 0.16, vol: 0.042, filter: 'highpass', freq: 2250, q: 1.1, at: 0.055 },
    ],
  },
  // Dramatic MOBA ultimate impact: deep cinematic sub-drop + triple steel chimes
  cyber_ult: {
    tones: [
      { f: 152, to: 42, d: 0.31, type: 'sine', vol: 0.088, at: 0 },
      { f: 242, to: 72, d: 0.22, type: 'sawtooth', vol: 0.042, at: 0 },
      { f: 880, to: 855, d: 0.18, type: 'triangle', vol: 0.052, at: 0.04 },
      { f: 1319, to: 1290, d: 0.2, type: 'sine', vol: 0.048, at: 0.105 },
      { f: 1760, to: 1720, d: 0.26, type: 'sine', vol: 0.05, at: 0.17 },
      { f: 2637, d: 0.24, type: 'sine', vol: 0.026, at: 0.185 },
    ],
    noise: [
      { d: 0.155, vol: 0.078, filter: 'lowpass', freq: 680, q: 1.1, at: 0 },
      { d: 0.115, vol: 0.052, filter: 'highpass', freq: 2950, q: 1.5, at: 0.03 },
    ],
  },
  // Triumphal warm esports brass/synth championship victory fanfare
  cyber_victory: {
    tones: [
      { f: 262, d: 0.44, type: 'triangle', vol: 0.04, at: 0 },
      { f: 523, d: 0.2, type: 'triangle', vol: 0.054, at: 0 },
      { f: 659, d: 0.2, type: 'triangle', vol: 0.054, at: 0.095 },
      { f: 784, d: 0.24, type: 'triangle', vol: 0.058, at: 0.19 },
      { f: 1047, d: 0.45, type: 'sine', vol: 0.064, at: 0.29 },
      { f: 1047, d: 0.42, type: 'triangle', vol: 0.036, at: 0.29 },
      { f: 1319, d: 0.4, type: 'sine', vol: 0.034, at: 0.33 },
      { f: 1568, d: 0.44, type: 'sine', vol: 0.026, at: 0.36 },
    ],
  },
  // Crisp kitchen service bell + bright POS terminal confirmation chime
  cyber_order: {
    tones: [
      { f: 1568, to: 1560, d: 0.25, type: 'sine', vol: 0.054, at: 0 },
      { f: 3136, to: 3110, d: 0.17, type: 'sine', vol: 0.026, at: 0 },
      { f: 1047, d: 0.09, type: 'triangle', vol: 0.042, at: 0.075 },
      { f: 1319, d: 0.15, type: 'sine', vol: 0.046, at: 0.14 },
    ],
    noise: [{ d: 0.014, vol: 0.036, filter: 'highpass', freq: 4500, q: 2.0, at: 0 }],
  },
  // Heavy thunderous Operator sniper crack + deep cavernous sub-reverb + bolt rack
  cyber_sniper: {
    tones: [
      { f: 138, to: 32, d: 0.28, type: 'sine', vol: 0.1, at: 0 },
      { f: 265, to: 52, d: 0.18, type: 'sawtooth', vol: 0.052, at: 0 },
      { f: 1960, to: 1120, d: 0.032, type: 'triangle', vol: 0.034, at: 0.16 },
    ],
    noise: [
      { d: 0.065, vol: 0.1, filter: 'bandpass', freq: 1400, q: 0.9, at: 0 },
      { d: 0.03, vol: 0.078, filter: 'highpass', freq: 3200, q: 1.0, at: 0 },
      { d: 0.22, vol: 0.05, filter: 'lowpass', freq: 480, q: 0.8, at: 0.045 },
    ],
  },
  // Tactile mechanical magazine release, mag seat thud & chamber bolt clack
  cyber_reload: {
    tones: [
      { f: 920, to: 540, d: 0.03, type: 'triangle', vol: 0.04, at: 0 },
      { f: 480, to: 260, d: 0.04, type: 'triangle', vol: 0.05, at: 0.11 },
      { f: 1460, to: 2180, d: 0.032, type: 'sine', vol: 0.036, at: 0.21 },
      { f: 1840, to: 980, d: 0.026, type: 'triangle', vol: 0.04, at: 0.245 },
    ],
    noise: [
      { d: 0.022, vol: 0.048, filter: 'bandpass', freq: 2400, q: 2.4, at: 0 },
      { d: 0.028, vol: 0.055, filter: 'bandpass', freq: 1200, q: 1.8, at: 0.11 },
      { d: 0.026, vol: 0.058, filter: 'highpass', freq: 3600, q: 2.2, at: 0.21 },
    ],
  },
  // Ultra-crisp short tactical body hitmarker tick
  cyber_hitmarker: {
    tones: [
      { f: 1980, to: 1320, d: 0.024, type: 'triangle', vol: 0.052, at: 0 },
      { f: 320, to: 140, d: 0.022, type: 'sine', vol: 0.04, at: 0 },
    ],
    noise: [{ d: 0.012, vol: 0.062, filter: 'bandpass', freq: 3400, q: 2.5, at: 0 }],
  },
  // Satisfying MOBA last-hit gold coin sparkle
  cyber_gold: {
    tones: [
      { f: 1319, d: 0.075, type: 'sine', vol: 0.052, at: 0 },
      { f: 1976, d: 0.11, type: 'sine', vol: 0.054, at: 0.052 },
      { f: 2637, d: 0.14, type: 'triangle', vol: 0.034, at: 0.095 },
      { f: 3951, d: 0.12, type: 'sine', vol: 0.02, at: 0.12 },
    ],
    noise: [{ d: 0.015, vol: 0.03, filter: 'highpass', freq: 5200, q: 2.0, at: 0 }],
  },
  // Exciting double/triple/ace kill streak ascending power chord
  cyber_kill_streak: {
    tones: [
      { f: 440, d: 0.24, type: 'triangle', vol: 0.044, at: 0 },
      { f: 880, d: 0.14, type: 'triangle', vol: 0.052, at: 0 },
      { f: 1109, d: 0.16, type: 'sine', vol: 0.054, at: 0.065 },
      { f: 1319, d: 0.2, type: 'sine', vol: 0.056, at: 0.13 },
      { f: 1760, d: 0.3, type: 'sine', vol: 0.06, at: 0.195 },
      { f: 2637, d: 0.28, type: 'sine', vol: 0.028, at: 0.22 },
    ],
    noise: [{ d: 0.03, vol: 0.042, filter: 'highpass', freq: 3800, q: 1.6, at: 0 }],
  },
  // Crisp tactile mechanical keyboard key switch click + PBT thock
  cyber_keyclick: {
    tones: [
      { f: 2850, to: 1620, d: 0.014, type: 'triangle', vol: 0.04, at: 0 },
      { f: 420, to: 185, d: 0.022, type: 'sine', vol: 0.044, at: 0.006 },
    ],
    noise: [
      { d: 0.011, vol: 0.06, filter: 'bandpass', freq: 3600, q: 2.6, at: 0 },
      { d: 0.016, vol: 0.04, filter: 'bandpass', freq: 950, q: 1.6, at: 0.008 },
    ],
  },
  // Punchy iconic VALORANT Vandal heavy rifle crack
  val_vandal: {
    tones: [
      { f: 185, to: 48, d: 0.11, type: 'sawtooth', vol: 0.072, at: 0 },
      { f: 520, to: 120, d: 0.055, type: 'triangle', vol: 0.055, at: 0 },
    ],
    noise: [
      { d: 0.045, vol: 0.095, filter: 'bandpass', freq: 1850, q: 0.9, at: 0 },
      { d: 0.08, vol: 0.055, filter: 'lowpass', freq: 650, q: 0.8, at: 0.015 },
    ],
  },
  // Tight suppressed VALORANT Phantom rapid thwip
  val_phantom: {
    tones: [
      { f: 340, to: 95, d: 0.065, type: 'triangle', vol: 0.052, at: 0 },
      { f: 1450, to: 480, d: 0.028, type: 'sine', vol: 0.036, at: 0 },
    ],
    noise: [{ d: 0.032, vol: 0.068, filter: 'bandpass', freq: 2450, q: 1.5, at: 0 }],
  },
  // Booming high-caliber Sheriff handcannon crack
  val_sheriff: {
    tones: [
      { f: 155, to: 38, d: 0.19, type: 'sawtooth', vol: 0.088, at: 0 },
      { f: 980, to: 210, d: 0.08, type: 'triangle', vol: 0.054, at: 0 },
    ],
    noise: [
      { d: 0.055, vol: 0.098, filter: 'bandpass', freq: 1550, q: 0.85, at: 0 },
      { d: 0.14, vol: 0.048, filter: 'lowpass', freq: 520, q: 0.9, at: 0.03 },
    ],
  },
  // Fast tight suppressed Spectre SMG pop
  val_spectre: {
    tones: [{ f: 420, to: 140, d: 0.045, type: 'triangle', vol: 0.044, at: 0 }],
    noise: [{ d: 0.024, vol: 0.055, filter: 'bandpass', freq: 2900, q: 1.8, at: 0 }],
  },
  // Crisp tactical melee knife slash
  val_knife: {
    tones: [{ f: 1120, to: 360, d: 0.085, type: 'triangle', vol: 0.038, at: 0 }],
    noise: [{ d: 0.075, vol: 0.062, filter: 'highpass', freq: 2600, q: 1.2, at: 0 }],
  },
  // Hollow deep VALORANT Dark Cover / Cloudburst smoke bloom
  val_smoke: {
    tones: [
      { f: 190, to: 62, d: 0.28, type: 'sine', vol: 0.068, at: 0 },
      { f: 118, to: 54, d: 0.32, type: 'triangle', vol: 0.042, at: 0.04 },
    ],
    noise: [{ d: 0.24, vol: 0.078, filter: 'lowpass', freq: 820, q: 0.9, at: 0.01 }],
  },
  // Sharp Curveball flashbang pop + high tinnitus ring
  val_flash_pop: {
    tones: [
      { f: 2640, to: 1980, d: 0.28, type: 'sine', vol: 0.062, at: 0.015 },
      { f: 3960, to: 3420, d: 0.24, type: 'sine', vol: 0.038, at: 0.02 },
    ],
    noise: [
      { d: 0.04, vol: 0.11, filter: 'highpass', freq: 2800, q: 0.8, at: 0 },
      { d: 0.14, vol: 0.055, filter: 'bandpass', freq: 1800, q: 1.2, at: 0.02 },
    ],
  },
  // Eerie Omen Paranoia nearsight shadow wave
  val_paranoia: {
    tones: [
      { f: 210, to: 68, d: 0.36, type: 'sawtooth', vol: 0.052, at: 0 },
      { f: 315, to: 92, d: 0.32, type: 'sine', vol: 0.056, at: 0.04 },
    ],
    noise: [{ d: 0.25, vol: 0.072, filter: 'bandpass', freq: 620, q: 1.5, at: 0 }],
  },
  // Phoenix Hot Hands / Blaze fiery ignition crackle
  val_molly: {
    tones: [
      { f: 280, to: 85, d: 0.22, type: 'sawtooth', vol: 0.046, at: 0 },
      { f: 740, to: 210, d: 0.14, type: 'triangle', vol: 0.04, at: 0.02 },
    ],
    noise: [
      { d: 0.22, vol: 0.085, filter: 'bandpass', freq: 1350, q: 0.9, at: 0 },
      { d: 0.16, vol: 0.048, filter: 'highpass', freq: 3400, q: 1.4, at: 0.04 },
    ],
  },
  // Iconic Sova Recon Bolt radar sonar pulse
  val_recon_ping: {
    tones: [
      { f: 880, to: 1760, d: 0.18, type: 'sine', vol: 0.06, at: 0 },
      { f: 1760, to: 1320, d: 0.22, type: 'sine', vol: 0.042, at: 0.12 },
    ],
  },
  // Sova Shock Bolt electric arc blast
  val_shock_blast: {
    tones: [
      { f: 640, to: 110, d: 0.2, type: 'sawtooth', vol: 0.068, at: 0 },
      { f: 2240, to: 420, d: 0.15, type: 'square', vol: 0.036, at: 0 },
    ],
    noise: [{ d: 0.16, vol: 0.082, filter: 'bandpass', freq: 2400, q: 1.1, at: 0 }],
  },
  // Sage Barrier Orb crystalline ice wall raise
  val_ice_wall: {
    tones: [
      { f: 523, to: 1047, d: 0.24, type: 'triangle', vol: 0.056, at: 0 },
      { f: 784, to: 1568, d: 0.26, type: 'sine', vol: 0.048, at: 0.05 },
      { f: 180, to: 90, d: 0.22, type: 'sine', vol: 0.054, at: 0 },
    ],
    noise: [{ d: 0.18, vol: 0.062, filter: 'highpass', freq: 3100, q: 1.4, at: 0.02 }],
  },
  // Sage Ice Wall segment shatter
  val_ice_break: {
    tones: [
      { f: 2200, to: 920, d: 0.1, type: 'triangle', vol: 0.052, at: 0 },
      { f: 1640, to: 640, d: 0.12, type: 'sine', vol: 0.044, at: 0.03 },
    ],
    noise: [{ d: 0.14, vol: 0.088, filter: 'highpass', freq: 3800, q: 1.2, at: 0 }],
  },
  // Sage Healing Orb jade chime
  val_heal: {
    tones: [
      { f: 523, d: 0.16, type: 'sine', vol: 0.048, at: 0 },
      { f: 659, d: 0.18, type: 'sine', vol: 0.052, at: 0.07 },
      { f: 1047, d: 0.28, type: 'sine', vol: 0.055, at: 0.14 },
    ],
  },
  // Omen Shrouded Step / Ult dark phase teleport
  val_tp: {
    tones: [
      { f: 160, to: 520, d: 0.18, type: 'sine', vol: 0.055, at: 0 },
      { f: 520, to: 110, d: 0.22, type: 'triangle', vol: 0.055, at: 0.14 },
    ],
    noise: [{ d: 0.22, vol: 0.055, filter: 'bandpass', freq: 950, q: 1.6, at: 0.04 }],
  },
  // Buy Phase energy barrier drop
  val_barrier_drop: {
    tones: [
      { f: 440, to: 165, d: 0.28, type: 'sawtooth', vol: 0.048, at: 0 },
      { f: 880, to: 330, d: 0.24, type: 'triangle', vol: 0.044, at: 0.02 },
    ],
    noise: [{ d: 0.18, vol: 0.06, filter: 'lowpass', freq: 1100, q: 1.1, at: 0 }],
  },
  // Iconic planted Spike pulse beep
  val_spike_beep: {
    tones: [
      { f: 1480, d: 0.065, type: 'sine', vol: 0.058, at: 0 },
      { f: 2960, d: 0.05, type: 'triangle', vol: 0.026, at: 0 },
    ],
  },
  // Spike armed confirmation
  val_spike_plant: {
    tones: [
      { f: 740, d: 0.08, type: 'triangle', vol: 0.054, at: 0 },
      { f: 988, d: 0.08, type: 'triangle', vol: 0.054, at: 0.08 },
      { f: 1480, d: 0.24, type: 'sine', vol: 0.064, at: 0.16 },
    ],
  },
  // Spike defused relief harmonic chord
  val_spike_defuse: {
    tones: [
      { f: 587, d: 0.14, type: 'sine', vol: 0.054, at: 0 },
      { f: 880, d: 0.16, type: 'sine', vol: 0.056, at: 0.08 },
      { f: 1175, d: 0.22, type: 'triangle', vol: 0.058, at: 0.16 },
      { f: 1760, d: 0.34, type: 'sine', vol: 0.062, at: 0.24 },
    ],
  },
  // Buy Menu weapon/ability tactical equip click
  val_buy: {
    tones: [
      { f: 980, to: 1480, d: 0.05, type: 'triangle', vol: 0.046, at: 0 },
      { f: 1480, d: 0.08, type: 'sine', vol: 0.044, at: 0.045 },
    ],
    noise: [{ d: 0.02, vol: 0.042, filter: 'highpass', freq: 3400, q: 2.0, at: 0 }],
  },
  farm_water: { f: [280, 360, 420], d: 0.08, type: 'triangle', vol: 0.06 },
  farm_harvest: { f: [587, 880, 1174], d: 0.1, type: 'triangle', vol: 0.07 },
  farm_plant: { f: [220, 330], d: 0.06, type: 'sine', vol: 0.05 },
  farm_till: { f: [175, 130, 195], d: 0.055, type: 'triangle', vol: 0.06 },
  farm_fertilize: { f: [440, 587, 740], d: 0.055, type: 'sine', vol: 0.05 },
  farm_pet: { f: [523, 659, 784], d: 0.065, type: 'sine', vol: 0.055 },
  farm_animal_collect: { f: [659, 880, 1046], d: 0.075, type: 'triangle', vol: 0.06 },
  farm_artisan_start: { f: [311, 392, 466], d: 0.065, type: 'triangle', vol: 0.05 },
  farm_artisan_done: { f: [587, 740, 880, 1175], d: 0.085, type: 'triangle', vol: 0.065 },
  farm_order_complete: { f: [523, 659, 784, 1046, 1319], d: 0.095, type: 'square', vol: 0.055 },
  farm_unlock: { f: [440, 554, 659, 880], d: 0.085, type: 'triangle', vol: 0.065 },
  farm_level_up: { f: [523, 659, 784, 1046, 1568], d: 0.11, type: 'triangle', vol: 0.075 },
  farm_tractor_start: { f: [110, 146, 130, 196], d: 0.075, type: 'sawtooth', vol: 0.045 },
  farm_tractor_sweep: { f: [220, 330, 440, 587], d: 0.055, type: 'triangle', vol: 0.06 },
  farm_helper_sync: { f: [523, 659, 784, 988, 1046], d: 0.065, type: 'sine', vol: 0.06 },
  farm_boat_horn: { f: [196, 147, 294], d: 0.14, type: 'triangle', vol: 0.055 },
  farm_portal_warp: { f: [440, 554, 659, 880, 1109], d: 0.06, type: 'sine', vol: 0.05 },
  thunder: { f: [85, 70, 58, 48, 40], d: 0.38, type: 'sawtooth', vol: 0.12 },
  // Task 35 — porcelain flush: a gurgle down the trapway, then the cistern refilling.
  toilet_flush: { f: [330, 240, 180, 240, 420, 560, 700], d: 0.13, type: 'sine', vol: 0.075 },
  wind_gust: { f: [140, 210, 175, 120], d: 0.28, type: 'sine', vol: 0.08 },
  santa_bells: {
    tones: [
      // Sparkling sleigh-bell jingle motif (E5-E5-E5, E5-E5-E5, E5-G5-C5-D5-E5 sparkle)
      { f: 1318.5, d: 0.11, type: 'triangle', vol: 0.055, at: 0.0 },
      { f: 2637.0, d: 0.08, type: 'sine', vol: 0.025, at: 0.0 },
      { f: 1318.5, d: 0.11, type: 'triangle', vol: 0.055, at: 0.13 },
      { f: 1318.5, d: 0.22, type: 'triangle', vol: 0.06, at: 0.26 },
      { f: 1567.98, d: 0.12, type: 'triangle', vol: 0.055, at: 0.5 },
      { f: 1046.5, d: 0.12, type: 'triangle', vol: 0.05, at: 0.63 },
      { f: 1174.66, d: 0.12, type: 'triangle', vol: 0.05, at: 0.76 },
      { f: 1318.5, d: 0.32, type: 'triangle', vol: 0.065, at: 0.89 },
      { f: 2637.0, d: 0.24, type: 'sine', vol: 0.028, at: 0.89 },
    ],
    noise: [
      { d: 0.09, vol: 0.014, at: 0.02, filter: 'highpass', freq: 5200 },
      { d: 0.09, vol: 0.014, at: 0.28, filter: 'highpass', freq: 5600 },
      { d: 0.14, vol: 0.016, at: 0.9, filter: 'highpass', freq: 5400 },
    ],
  },
  christmas_chime: {
    tones: [
      { f: 1046.5, d: 0.12, type: 'sine', vol: 0.055, at: 0.0 },
      { f: 1318.5, d: 0.14, type: 'sine', vol: 0.055, at: 0.09 },
      { f: 1567.98, d: 0.16, type: 'triangle', vol: 0.06, at: 0.18 },
      { f: 2093.0, d: 0.34, type: 'sine', vol: 0.06, at: 0.28 },
    ],
  },
};

/** Tiny synthesized sound effects — no audio assets required. `pitch` tunes one up or down. */
export function play(cue: Cue, pitch = 1) {
  if (useUi.getState().muted) return;
  try {
    const audio = getOrCreateAudioContext();
    if (!audio) return;
    if (audio.state === 'suspended') {
      void audio.resume().catch(() => undefined);
    }
    const spec = CUES[cue];
    const now = audio.currentTime;
    if (!('f' in spec)) {
      if (spec.tones) {
        for (const tone of spec.tones) {
          const start = now + (tone.at ?? 0);
          const osc = audio.createOscillator();
          const gain = audio.createGain();
          osc.type = tone.type;
          osc.frequency.setValueAtTime(tone.f * pitch, start);
          if (tone.to !== undefined && tone.to > 0) {
            osc.frequency.exponentialRampToValueAtTime(tone.to * pitch, start + tone.d);
          }
          gain.gain.setValueAtTime(tone.vol, start);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.d);
          osc.connect(gain).connect(audio.destination);
          osc.start(start);
          osc.stop(start + tone.d);
        }
      }
      if (spec.noise) {
        const buf = getNoiseBuffer(audio);
        for (const layer of spec.noise) {
          const start = now + (layer.at ?? 0);
          const src = audio.createBufferSource();
          src.buffer = buf;
          const gain = audio.createGain();
          gain.gain.setValueAtTime(layer.vol, start);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + layer.d);
          if (layer.filter) {
            const filter = audio.createBiquadFilter();
            filter.type = layer.filter;
            filter.frequency.setValueAtTime(layer.freq ?? 1600, start);
            if (layer.q !== undefined) filter.Q.setValueAtTime(layer.q, start);
            src.connect(filter).connect(gain).connect(audio.destination);
          } else {
            src.connect(gain).connect(audio.destination);
          }
          src.start(start);
          src.stop(start + layer.d);
        }
      }
      return;
    }
    let t = now;
    for (const f of spec.f) {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = spec.type;
      osc.frequency.value = f * pitch;
      gain.gain.setValueAtTime(spec.vol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + spec.d);
      osc.connect(gain).connect(audio.destination);
      osc.start(t);
      osc.stop(t + spec.d);
      t += spec.d * 0.9;
    }
  } catch {
    // audio is optional
  }
}

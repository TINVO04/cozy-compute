import type { ValAbilitySlot, ValAgentId, ValWeaponId } from '@cozy/game-data';
import { useUi } from '../../../../lib/store';

export type ValFootstepSurface = 'stone' | 'wood' | 'ice';

export type ValAbilityAudioKind =
  | ValAbilitySlot
  | 'smoke'
  | 'flash'
  | 'ice_break'
  | 'recon_ping'
  | 'shock'
  | 'tp'
  | 'heal'
  | 'resurrect'
  | 'hunters_beam'
  | 'omen_tp_start'
  | 'omen_tp_arrive'
  | 'reyna_leer'
  | 'reyna_devour'
  | 'reyna_dismiss'
  | 'reyna_empress'
  | 'brim_stim'
  | 'brim_sky_smoke'
  | 'brim_orbital'
  | 'chamber_trap'
  | 'chamber_tp'
  | 'chamber_ult'
  | 'bow_draw';

export type ValSpikeEventAudioKind =
  'plant_start' | 'planted' | 'defuse_start' | 'defuse_half' | 'defused' | 'detonate';

export type ValUiAudioKind =
  | 'buy'
  | 'sell'
  | 'hover'
  | 'lock_in'
  | 'barrier_drop'
  | 'round_win'
  | 'round_lose'
  | 'match_win'
  | 'match_lose';

interface ToneSpec {
  f: number;
  to?: number;
  d: number;
  type: OscillatorType;
  vol: number;
  at?: number;
  attack?: number;
  detune?: number;
}

interface NoiseSpec {
  d: number;
  vol: number;
  at?: number;
  filter?: BiquadFilterType;
  freq?: number;
  freqTo?: number;
  q?: number;
  attack?: number;
}

/**
 * Iconic VALORANT rising pentatonic kill chime frequencies:
 * 1K: C5 -> 2K: D5 -> 3K: E5 -> 4K: G5 -> 5K ACE: C6 + harmonized brass-bell chord!
 */
const PENTATONIC_KILL_HZ = [523.25, 587.33, 659.25, 783.99, 1046.5] as const;

class ValorantAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  private getContext(): { ctx: AudioContext; out: AudioNode } | null {
    if (!this.enabled) return null;
    try {
      if (useUi.getState().muted) return null;
    } catch {
      // Safe fallback if store isn't ready in isolated test runners
    }
    if (typeof window === 'undefined') return null;

    try {
      const AudioCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;

      if (!this.ctx) {
        this.ctx = new AudioCtor();
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-12, this.ctx.currentTime);
        compressor.knee.setValueAtTime(18, this.ctx.currentTime);
        compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
        compressor.attack.setValueAtTime(0.002, this.ctx.currentTime);
        compressor.release.setValueAtTime(0.14, this.ctx.currentTime);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.92, this.ctx.currentTime);

        gain.connect(compressor).connect(this.ctx.destination);
        this.masterGain = gain;
      }

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }

      return this.masterGain ? { ctx: this.ctx, out: this.masterGain } : null;
    } catch {
      return null;
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.max(1, Math.floor(ctx.sampleRate * 2.2));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private playSynth(tones: ToneSpec[], noises: NoiseSpec[] = [], pitchJitter = 0): void {
    const audio = this.getContext();
    if (!audio) return;

    try {
      const { ctx, out } = audio;
      const now = ctx.currentTime;
      const jitterMult = pitchJitter > 0 ? 1 + (Math.random() * 2 - 1) * pitchJitter : 1;

      for (const t of tones) {
        const start = now + (t.at ?? 0);
        const dur = Math.max(0.008, t.d);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = t.type;
        const startFreq = Math.max(20, t.f * jitterMult);
        osc.frequency.setValueAtTime(startFreq, start);
        if (t.detune !== undefined) {
          osc.detune.setValueAtTime(t.detune, start);
        }
        if (t.to !== undefined && t.to > 0) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(20, t.to * jitterMult), start + dur);
        }

        const atk = Math.min(dur * 0.4, t.attack ?? 0.003);
        const peak = Math.max(0.0005, t.vol);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(peak, start + atk);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

        osc.connect(gain).connect(out);
        osc.start(start);
        osc.stop(start + dur + 0.015);
      }

      if (noises.length > 0) {
        const buf = this.getNoiseBuffer(ctx);
        for (const n of noises) {
          const start = now + (n.at ?? 0);
          const dur = Math.max(0.008, n.d);
          const src = ctx.createBufferSource();
          src.buffer = buf;
          if (dur > buf.duration) {
            src.loop = true;
          }

          const gain = ctx.createGain();
          const atk = Math.min(dur * 0.4, n.attack ?? 0.002);
          const peak = Math.max(0.0005, n.vol);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.linearRampToValueAtTime(peak, start + atk);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

          if (n.filter) {
            const filter = ctx.createBiquadFilter();
            filter.type = n.filter;
            const fStart = Math.max(30, (n.freq ?? 1600) * jitterMult);
            filter.frequency.setValueAtTime(fStart, start);
            if (n.freqTo !== undefined && n.freqTo > 0) {
              filter.frequency.exponentialRampToValueAtTime(Math.max(30, n.freqTo * jitterMult), start + dur);
            }
            if (n.q !== undefined) {
              filter.Q.setValueAtTime(n.q, start);
            }
            src.connect(filter).connect(gain).connect(out);
          } else {
            src.connect(gain).connect(out);
          }

          src.start(start);
          src.stop(start + dur + 0.02);
        }
      }
    } catch {
      // Audio playback must never break gameplay
    }
  }

  /**
   * 18 unmistakable weapon acoustic profiles covering melee, sidearms, SMGs, shotguns, rifles, snipers & HMGs,
   * plus Chamber's signature Headhunter heavy pistol & Tour De Force gilded sniper!
   */
  public playWeaponShot(weapon: ValWeaponId | 'headhunter' | 'tour_de_force', suppressed?: boolean): void {
    if (weapon === 'headhunter') {
      this.playHeadhunterShot();
      return;
    }
    if (weapon === 'tour_de_force') {
      this.playTourDeForceShot();
      return;
    }
    const isSuppressed = suppressed ?? (weapon === 'ghost' || weapon === 'spectre' || weapon === 'phantom');

    switch (weapon) {
      case 'knife':
        // Metallic blade air slice *shing*
        this.playSynth(
          [
            { f: 1480, to: 380, d: 0.08, type: 'triangle', vol: 0.055 },
            { f: 3120, to: 2450, d: 0.13, type: 'sine', vol: 0.036, at: 0.012 },
            { f: 420, to: 160, d: 0.065, type: 'sine', vol: 0.042 },
          ],
          [
            { d: 0.085, vol: 0.082, filter: 'highpass', freq: 2900, freqTo: 1800, q: 1.4 },
            { d: 0.07, vol: 0.056, filter: 'bandpass', freq: 1550, q: 1.8, at: 0.01 },
          ],
          0.03,
        );
        return;

      case 'classic':
        // Crisp compact 9mm tactical snap + slide click
        this.playSynth(
          [
            { f: 340, to: 88, d: 0.065, type: 'triangle', vol: 0.095 },
            { f: 1450, to: 420, d: 0.028, type: 'sawtooth', vol: 0.042 },
            { f: 2400, to: 1550, d: 0.018, type: 'triangle', vol: 0.026, at: 0.032 },
          ],
          [
            { d: 0.036, vol: 0.105, filter: 'bandpass', freq: 2150, q: 1.1 },
            { d: 0.018, vol: 0.068, filter: 'highpass', freq: 3800, q: 1.2 },
          ],
          0.025,
        );
        return;

      case 'shorty':
        // Stubby wide double-barrel sawed-off boom
        this.playSynth(
          [
            { f: 165, to: 38, d: 0.165, type: 'sawtooth', vol: 0.115 },
            { f: 108, to: 32, d: 0.19, type: 'sine', vol: 0.125 },
            { f: 680, to: 155, d: 0.065, type: 'triangle', vol: 0.065 },
          ],
          [
            { d: 0.09, vol: 0.14, filter: 'bandpass', freq: 1150, freqTo: 480, q: 0.75 },
            { d: 0.15, vol: 0.078, filter: 'lowpass', freq: 620, q: 0.8, at: 0.02 },
          ],
          0.02,
        );
        return;

      case 'frenzy':
        // Rapid bright high-energy auto-pistol bark
        this.playSynth(
          [
            { f: 420, to: 118, d: 0.052, type: 'sawtooth', vol: 0.072 },
            { f: 1680, to: 520, d: 0.022, type: 'triangle', vol: 0.042 },
          ],
          [
            { d: 0.032, vol: 0.092, filter: 'bandpass', freq: 2550, q: 1.25 },
            { d: 0.02, vol: 0.058, filter: 'highpass', freq: 4100, q: 1.0 },
          ],
          0.035,
        );
        return;

      case 'ghost':
        // Silky damped suppressed pistol *pft-thwip*
        this.playSynth(
          [
            { f: 520, to: 145, d: 0.05, type: 'triangle', vol: 0.064 },
            { f: 2250, to: 820, d: 0.024, type: 'sine', vol: 0.036 },
            { f: 3100, to: 1900, d: 0.015, type: 'triangle', vol: 0.022, at: 0.028 },
          ],
          [
            { d: 0.028, vol: 0.082, filter: 'bandpass', freq: 3100, freqTo: 1850, q: 1.9 },
            { d: 0.016, vol: 0.05, filter: 'highpass', freq: 4800, q: 1.4 },
          ],
          0.025,
        );
        return;

      case 'sheriff':
        // Heavy .50 caliber handcannon boom + cylinder metallic ring
        this.playSynth(
          [
            { f: 158, to: 36, d: 0.22, type: 'sawtooth', vol: 0.12 },
            { f: 112, to: 30, d: 0.24, type: 'sine', vol: 0.13 },
            { f: 1080, to: 210, d: 0.085, type: 'triangle', vol: 0.072 },
            { f: 2940, to: 2280, d: 0.095, type: 'sine', vol: 0.028, at: 0.018 },
          ],
          [
            { d: 0.068, vol: 0.135, filter: 'bandpass', freq: 1480, freqTo: 580, q: 0.85 },
            { d: 0.18, vol: 0.065, filter: 'lowpass', freq: 520, q: 0.9, at: 0.03 },
          ],
          0.02,
        );
        return;

      case 'stinger':
        // Ultra-rapid tight bright SMG zip-crack
        this.playSynth(
          [
            { f: 460, to: 135, d: 0.04, type: 'sawtooth', vol: 0.062 },
            { f: 1920, to: 740, d: 0.018, type: 'triangle', vol: 0.036 },
          ],
          [
            { d: 0.024, vol: 0.085, filter: 'bandpass', freq: 2950, q: 1.35 },
            { d: 0.016, vol: 0.052, filter: 'highpass', freq: 4400, q: 1.1 },
          ],
          0.035,
        );
        return;

      case 'spectre':
        // Fast tight suppressed SMG *thwip-pop*
        this.playSynth(
          [
            { f: 410, to: 128, d: 0.042, type: 'triangle', vol: 0.062 },
            { f: 1620, to: 560, d: 0.02, type: 'sine', vol: 0.034 },
          ],
          [{ d: 0.024, vol: 0.074, filter: 'bandpass', freq: 2850, freqTo: 1650, q: 1.85 }],
          0.03,
        );
        return;

      case 'bucky':
        // Heavy booming pump shotgun blast + delayed pump rack *chk-chk*
        this.playSynth(
          [
            { f: 145, to: 32, d: 0.21, type: 'sawtooth', vol: 0.125 },
            { f: 96, to: 28, d: 0.24, type: 'sine', vol: 0.135 },
            { f: 620, to: 140, d: 0.08, type: 'triangle', vol: 0.07 },
            // Pump cycle tail
            { f: 1120, to: 680, d: 0.035, type: 'triangle', vol: 0.032, at: 0.24 },
            { f: 1640, to: 980, d: 0.032, type: 'triangle', vol: 0.036, at: 0.34 },
          ],
          [
            { d: 0.11, vol: 0.15, filter: 'bandpass', freq: 1020, freqTo: 420, q: 0.7 },
            { d: 0.18, vol: 0.08, filter: 'lowpass', freq: 540, q: 0.85, at: 0.025 },
            { d: 0.032, vol: 0.055, filter: 'bandpass', freq: 2600, q: 2.2, at: 0.24 },
            { d: 0.034, vol: 0.062, filter: 'highpass', freq: 3100, q: 2.0, at: 0.34 },
          ],
          0.02,
        );
        return;

      case 'judge':
        // Punchy rapid drum-fed tactical shotgun boom
        this.playSynth(
          [
            { f: 168, to: 42, d: 0.14, type: 'sawtooth', vol: 0.11 },
            { f: 105, to: 34, d: 0.16, type: 'sine', vol: 0.115 },
            { f: 840, to: 210, d: 0.055, type: 'triangle', vol: 0.06 },
          ],
          [
            { d: 0.075, vol: 0.135, filter: 'bandpass', freq: 1280, freqTo: 520, q: 0.85 },
            { d: 0.1, vol: 0.068, filter: 'lowpass', freq: 580, q: 0.9, at: 0.02 },
          ],
          0.025,
        );
        return;

      case 'bulldog':
        // Sharp metallic bullpup rifle crack
        this.playSynth(
          [
            { f: 245, to: 62, d: 0.082, type: 'sawtooth', vol: 0.09 },
            { f: 780, to: 195, d: 0.044, type: 'triangle', vol: 0.058 },
            { f: 2250, to: 1180, d: 0.02, type: 'triangle', vol: 0.032, at: 0.026 },
          ],
          [
            { d: 0.045, vol: 0.112, filter: 'bandpass', freq: 2050, q: 1.05 },
            { d: 0.065, vol: 0.052, filter: 'lowpass', freq: 720, q: 0.85, at: 0.015 },
          ],
          0.025,
        );
        return;

      case 'guardian':
        // Heavy high-caliber semi-auto DMR bark + crisp steel resonance
        this.playSynth(
          [
            { f: 175, to: 42, d: 0.155, type: 'sawtooth', vol: 0.108 },
            { f: 120, to: 36, d: 0.17, type: 'sine', vol: 0.11 },
            { f: 920, to: 240, d: 0.062, type: 'triangle', vol: 0.064 },
            { f: 2680, to: 1850, d: 0.048, type: 'sine', vol: 0.034, at: 0.016 },
          ],
          [
            { d: 0.056, vol: 0.125, filter: 'bandpass', freq: 1650, freqTo: 720, q: 0.9 },
            { d: 0.12, vol: 0.062, filter: 'lowpass', freq: 580, q: 0.85, at: 0.025 },
          ],
          0.02,
        );
        return;

      case 'phantom':
        // Silky iconic VALORANT suppressed Phantom *thwip-punch*
        this.playSynth(
          [
            { f: isSuppressed ? 310 : 210, to: 82, d: 0.068, type: 'triangle', vol: 0.082 },
            { f: 1580, to: 490, d: 0.03, type: 'sine', vol: 0.048 },
            { f: 124, to: 52, d: 0.062, type: 'sine', vol: 0.065 },
          ],
          [
            { d: 0.034, vol: 0.095, filter: 'bandpass', freq: 2450, freqTo: 1350, q: 1.55 },
            { d: 0.018, vol: 0.052, filter: 'highpass', freq: 4200, q: 1.3 },
          ],
          0.025,
        );
        return;

      case 'vandal':
        // Iconic VALORANT Vandal: punchy sharp 7.62 crack + sub-chest body kick + metallic bolt clack
        this.playSynth(
          [
            { f: 192, to: 46, d: 0.115, type: 'sawtooth', vol: 0.105 },
            { f: 128, to: 38, d: 0.125, type: 'sine', vol: 0.115 },
            { f: 620, to: 145, d: 0.055, type: 'triangle', vol: 0.07 },
            { f: 1950, to: 1020, d: 0.022, type: 'triangle', vol: 0.036, at: 0.034 },
          ],
          [
            { d: 0.048, vol: 0.128, filter: 'bandpass', freq: 1850, freqTo: 880, q: 0.95 },
            { d: 0.022, vol: 0.088, filter: 'highpass', freq: 3500, q: 1.0 },
            { d: 0.095, vol: 0.065, filter: 'lowpass', freq: 640, q: 0.85, at: 0.016 },
          ],
          0.024,
        );
        return;

      case 'marshal':
        // Crisp scout sniper crack + nimble lever-action metallic flick
        this.playSynth(
          [
            { f: 168, to: 38, d: 0.21, type: 'sawtooth', vol: 0.11 },
            { f: 110, to: 32, d: 0.24, type: 'sine', vol: 0.118 },
            { f: 1240, to: 310, d: 0.07, type: 'triangle', vol: 0.062 },
            // Crisp lever flick
            { f: 2240, to: 1420, d: 0.028, type: 'triangle', vol: 0.034, at: 0.21 },
            { f: 1750, to: 2580, d: 0.028, type: 'sine', vol: 0.032, at: 0.28 },
          ],
          [
            { d: 0.062, vol: 0.13, filter: 'bandpass', freq: 1620, freqTo: 650, q: 0.9 },
            { d: 0.18, vol: 0.062, filter: 'lowpass', freq: 540, q: 0.85, at: 0.035 },
            { d: 0.026, vol: 0.052, filter: 'highpass', freq: 3600, q: 2.0, at: 0.21 },
          ],
          0.018,
        );
        return;

      case 'operator':
        // THUNDEROUS anti-materiel Operator boom + cavernous tail + unmistakable heavy bolt rack!
        this.playSynth(
          [
            { f: 128, to: 28, d: 0.36, type: 'sine', vol: 0.155 },
            { f: 240, to: 44, d: 0.24, type: 'sawtooth', vol: 0.095 },
            { f: 880, to: 165, d: 0.11, type: 'triangle', vol: 0.072 },
            // Heavy metallic bolt-action rack *ch-clack*
            { f: 1480, to: 920, d: 0.042, type: 'triangle', vol: 0.042, at: 0.26 },
            { f: 2150, to: 1260, d: 0.04, type: 'triangle', vol: 0.046, at: 0.37 },
          ],
          [
            { d: 0.085, vol: 0.155, filter: 'bandpass', freq: 1260, freqTo: 420, q: 0.8 },
            { d: 0.038, vol: 0.115, filter: 'highpass', freq: 3100, q: 0.95 },
            { d: 0.32, vol: 0.085, filter: 'lowpass', freq: 440, freqTo: 180, q: 0.8, at: 0.04 },
            { d: 0.034, vol: 0.068, filter: 'bandpass', freq: 2950, q: 2.4, at: 0.26 },
            { d: 0.036, vol: 0.074, filter: 'highpass', freq: 3450, q: 2.2, at: 0.37 },
          ],
          0.014,
        );
        return;

      case 'ares':
        // Throaty box-fed LMG bark + metallic feed clack
        this.playSynth(
          [
            { f: 205, to: 55, d: 0.08, type: 'sawtooth', vol: 0.088 },
            { f: 130, to: 44, d: 0.085, type: 'sine', vol: 0.082 },
            { f: 1540, to: 880, d: 0.018, type: 'triangle', vol: 0.032, at: 0.022 },
          ],
          [
            { d: 0.042, vol: 0.105, filter: 'bandpass', freq: 1750, q: 1.0 },
            { d: 0.055, vol: 0.052, filter: 'lowpass', freq: 680, q: 0.9, at: 0.014 },
          ],
          0.03,
        );
        return;

      case 'odin':
        // Massive rapid rotary-shroud heavy machine gun thud + metallic whir
        this.playSynth(
          [
            { f: 148, to: 42, d: 0.095, type: 'sawtooth', vol: 0.098 },
            { f: 96, to: 34, d: 0.105, type: 'sine', vol: 0.105 },
            { f: 420, to: 140, d: 0.045, type: 'triangle', vol: 0.052 },
            { f: 1880, to: 1120, d: 0.018, type: 'square', vol: 0.022, at: 0.016 },
          ],
          [
            { d: 0.048, vol: 0.118, filter: 'bandpass', freq: 1380, freqTo: 620, q: 0.9 },
            { d: 0.07, vol: 0.068, filter: 'lowpass', freq: 520, q: 0.85, at: 0.012 },
          ],
          0.03,
        );
        return;
    }
  }

  /**
   * Chamber [Q] Headhunter — aristocratic high-caliber golden pistol crack + crisp brass-bell ring.
   */
  public playHeadhunterShot(): void {
    this.playSynth(
      [
        { f: 168, to: 38, d: 0.23, type: 'sawtooth', vol: 0.118 },
        { f: 118, to: 32, d: 0.25, type: 'sine', vol: 0.13 },
        { f: 1280, to: 260, d: 0.085, type: 'triangle', vol: 0.074 },
        // Signature gilded brass chamber ring
        { f: 2349.3, to: 2217.5, d: 0.16, type: 'sine', vol: 0.042, at: 0.014 },
        { f: 3520, to: 3136, d: 0.12, type: 'triangle', vol: 0.028, at: 0.018 },
      ],
      [
        { d: 0.064, vol: 0.132, filter: 'bandpass', freq: 1680, freqTo: 640, q: 0.95 },
        { d: 0.028, vol: 0.095, filter: 'highpass', freq: 3800, q: 1.3 },
        { d: 0.18, vol: 0.065, filter: 'lowpass', freq: 520, q: 0.85, at: 0.03 },
      ],
      0.016,
    );
  }

  /**
   * Chamber [X] Tour De Force — thunderous gilded sniper cannon + shimmering French brass overtone + bolt cycle.
   */
  public playTourDeForceShot(): void {
    this.playSynth(
      [
        { f: 122, to: 26, d: 0.42, type: 'sine', vol: 0.16 },
        { f: 252, to: 42, d: 0.26, type: 'sawtooth', vol: 0.1 },
        { f: 960, to: 180, d: 0.12, type: 'triangle', vol: 0.075 },
        // Luxurious shimmering golden harmonic resonance
        { f: 1174.66, to: 1108.7, d: 0.34, type: 'sine', vol: 0.052, at: 0.015 },
        { f: 1760, to: 1661.2, d: 0.28, type: 'triangle', vol: 0.038, at: 0.022 },
        { f: 2637, to: 2489, d: 0.22, type: 'sine', vol: 0.028, at: 0.028 },
        // Crisp aristocratic gold bolt flick
        { f: 1680, to: 1080, d: 0.038, type: 'triangle', vol: 0.044, at: 0.24 },
        { f: 2489, to: 1568, d: 0.036, type: 'sine', vol: 0.046, at: 0.34 },
      ],
      [
        { d: 0.09, vol: 0.155, filter: 'bandpass', freq: 1420, freqTo: 460, q: 0.85 },
        { d: 0.042, vol: 0.12, filter: 'highpass', freq: 3400, q: 1.0 },
        { d: 0.36, vol: 0.088, filter: 'lowpass', freq: 460, freqTo: 180, q: 0.8, at: 0.04 },
        { d: 0.032, vol: 0.068, filter: 'bandpass', freq: 3200, q: 2.5, at: 0.24 },
        { d: 0.034, vol: 0.072, filter: 'highpass', freq: 3800, q: 2.3, at: 0.34 },
      ],
      0.012,
    );
  }

  /**
   * Tactile weapon equip sound — metallic knife *shing* draw or gun slide/bolt settle.
   */
  public playWeaponEquip(weapon: ValWeaponId): void {
    if (weapon === 'knife') {
      this.playSynth(
        [
          { f: 1680, to: 3320, d: 0.095, type: 'sine', vol: 0.042 },
          { f: 3480, to: 2950, d: 0.14, type: 'triangle', vol: 0.028, at: 0.045 },
        ],
        [{ d: 0.09, vol: 0.062, filter: 'highpass', freq: 3400, q: 2.1 }],
        0.02,
      );
      return;
    }

    const isHeavy = weapon === 'operator' || weapon === 'marshal' || weapon === 'ares' || weapon === 'odin';
    const isShotgun = weapon === 'bucky' || weapon === 'judge' || weapon === 'shorty';

    if (isHeavy) {
      this.playSynth(
        [
          { f: 320, to: 165, d: 0.065, type: 'triangle', vol: 0.056 },
          { f: 1180, to: 1720, d: 0.048, type: 'triangle', vol: 0.042, at: 0.085 },
          { f: 1420, to: 740, d: 0.045, type: 'triangle', vol: 0.048, at: 0.155 },
        ],
        [
          { d: 0.042, vol: 0.06, filter: 'bandpass', freq: 1150, q: 1.6 },
          { d: 0.045, vol: 0.068, filter: 'bandpass', freq: 2700, q: 2.2, at: 0.085 },
        ],
      );
      return;
    }

    if (isShotgun) {
      this.playSynth(
        [
          { f: 420, to: 210, d: 0.055, type: 'triangle', vol: 0.054 },
          { f: 1380, to: 880, d: 0.038, type: 'triangle', vol: 0.046, at: 0.08 },
        ],
        [
          { d: 0.04, vol: 0.064, filter: 'bandpass', freq: 1850, q: 1.9 },
          { d: 0.036, vol: 0.06, filter: 'highpass', freq: 2900, q: 2.0, at: 0.08 },
        ],
      );
      return;
    }

    // Crisp sidearm / SMG / rifle draw click
    this.playSynth(
      [
        { f: 760, to: 420, d: 0.032, type: 'triangle', vol: 0.042 },
        { f: 1860, to: 1180, d: 0.028, type: 'triangle', vol: 0.038, at: 0.052 },
      ],
      [
        { d: 0.028, vol: 0.052, filter: 'bandpass', freq: 2300, q: 2.0 },
        { d: 0.024, vol: 0.05, filter: 'highpass', freq: 3400, q: 2.2, at: 0.05 },
      ],
    );
  }

  /**
   * Three-stage tactile reload: magazine release click -> firm mag seat thud -> bolt/slide rack.
   */
  public playWeaponReload(weapon: ValWeaponId): void {
    if (weapon === 'knife') return;
    const isHeavy = weapon === 'operator' || weapon === 'ares' || weapon === 'odin';
    const scale = isHeavy ? 1.25 : 1.0;

    this.playSynth(
      [
        // 1) Mag latch release
        { f: 1020, to: 580, d: 0.032, type: 'triangle', vol: 0.048, at: 0 },
        // 2) New mag seat thud
        { f: 440, to: 210, d: 0.048, type: 'triangle', vol: 0.062, at: 0.14 * scale },
        { f: 220, to: 95, d: 0.055, type: 'sine', vol: 0.055, at: 0.14 * scale },
        // 3) Bolt pull & forward chamber rack
        { f: 1460, to: 2240, d: 0.036, type: 'sine', vol: 0.042, at: 0.28 * scale },
        { f: 1960, to: 1040, d: 0.032, type: 'triangle', vol: 0.05, at: 0.33 * scale },
      ],
      [
        { d: 0.025, vol: 0.056, filter: 'bandpass', freq: 2550, q: 2.4, at: 0 },
        { d: 0.036, vol: 0.068, filter: 'bandpass', freq: 1180, q: 1.7, at: 0.14 * scale },
        { d: 0.03, vol: 0.066, filter: 'highpass', freq: 3600, q: 2.2, at: 0.28 * scale },
        { d: 0.026, vol: 0.058, filter: 'bandpass', freq: 2800, q: 2.4, at: 0.33 * scale },
      ],
    );
  }

  /**
   * Razor-sharp high-tech metallic ADS optical zoom *tick-whir* for Operator/Marshal/rifles.
   */
  public playScopeZoom(zoomLevel: number): void {
    if (zoomLevel <= 0) {
      // Unscope downward optical click
      this.playSynth(
        [
          { f: 1620, to: 920, d: 0.038, type: 'sine', vol: 0.038 },
          { f: 840, to: 520, d: 0.034, type: 'triangle', vol: 0.028, at: 0.015 },
        ],
        [{ d: 0.02, vol: 0.038, filter: 'highpass', freq: 3600, q: 2.4 }],
      );
      return;
    }

    const highZoom = zoomLevel >= 2;
    const base = highZoom ? 1860 : 1360;
    this.playSynth(
      [
        { f: base, to: base * 1.48, d: 0.045, type: 'sine', vol: 0.044 },
        { f: base * 1.85, to: base * 1.65, d: 0.035, type: 'triangle', vol: 0.028, at: 0.028 },
      ],
      [{ d: 0.024, vol: 0.048, filter: 'bandpass', freq: highZoom ? 4400 : 3400, q: 2.8 }],
    );
  }

  /**
   * Crunchy VALORANT headshot metallic *DINK!* + helmet spark vs crisp muted body hitmarker.
   */
  public playHit(headshot: boolean, armorHit: boolean): void {
    if (headshot) {
      this.playSynth(
        [
          // Signature metallic skull/helmet DINK!
          { f: 2637, to: 2489, d: 0.075, type: 'triangle', vol: 0.095 },
          { f: 4186, to: 3820, d: 0.058, type: 'sine', vol: 0.068 },
          { f: armorHit ? 5274 : 3322, to: armorHit ? 4698 : 2840, d: 0.045, type: 'sine', vol: 0.046 },
          { f: 460, to: 170, d: 0.048, type: 'triangle', vol: 0.072 },
        ],
        [
          { d: 0.028, vol: 0.115, filter: 'bandpass', freq: armorHit ? 4300 : 3650, q: 2.4 },
          { d: 0.018, vol: 0.075, filter: 'highpass', freq: 5200, q: 1.6 },
        ],
        0.015,
      );
      return;
    }

    // Crisp muted body hitmarker (with subtle armor crunch if hitting shield)
    this.playSynth(
      [
        { f: armorHit ? 1680 : 1380, to: armorHit ? 940 : 720, d: 0.026, type: 'triangle', vol: 0.058 },
        { f: 310, to: 135, d: 0.028, type: 'sine', vol: 0.052 },
      ],
      [{ d: 0.016, vol: 0.072, filter: 'bandpass', freq: armorHit ? 3100 : 2250, q: 2.2 }],
      0.025,
    );
  }

  /**
   * THE ICONIC VALORANT PENTATONIC KILL CHIME (1K -> 2K -> 3K -> 4K -> 5K ACE)!
   * Ascending C5 -> D5 -> E5 -> G5 -> C6 with metallic bell overtones + sub-impact + ACE brass chord!
   */
  public playKillChime(streak: number, headshot: boolean): void {
    const idx = Math.max(0, Math.min(4, Math.floor((streak || 1) - 1)));
    const fundamental = PENTATONIC_KILL_HZ[idx] ?? 523.25;
    const isAce = streak >= 5;

    const tones: ToneSpec[] = [
      // Tight visceral low-end kill confirmation thump
      { f: 145, to: 42, d: 0.15, type: 'sine', vol: 0.115, at: 0 },
      { f: 240, to: 78, d: 0.09, type: 'triangle', vol: 0.062, at: 0 },
      // Primary pentatonic metallic bell voice (fundamental + detuned shimmer pair)
      { f: fundamental, d: isAce ? 0.56 : 0.34, type: 'triangle', vol: 0.095, at: 0.012 },
      { f: fundamental, d: isAce ? 0.52 : 0.3, type: 'sine', vol: 0.078, at: 0.012, detune: 5 },
      // Signature metallic harmonic overtone shimmer (octave + 12th)
      {
        f: fundamental * 2,
        to: fundamental * 1.99,
        d: isAce ? 0.44 : 0.24,
        type: 'sine',
        vol: 0.048,
        at: 0.016,
      },
      { f: fundamental * 3, d: 0.18, type: 'sine', vol: 0.024, at: 0.02 },
    ];

    if (headshot) {
      // Extra razor-sharp bright headshot crystalline sparkle
      tones.push(
        { f: fundamental * 4, d: 0.16, type: 'sine', vol: 0.026, at: 0.01 },
        { f: 3136, to: 2960, d: 0.12, type: 'triangle', vol: 0.032, at: 0.008 },
      );
    }

    if (isAce) {
      // Glorious 5K ACE harmonized E5 / G5 / C6 / C7 brass-bell fanfare chord!
      tones.push(
        { f: 659.25, d: 0.62, type: 'triangle', vol: 0.072, at: 0.04 }, // E5
        { f: 783.99, d: 0.64, type: 'triangle', vol: 0.074, at: 0.075 }, // G5
        { f: 1046.5, d: 0.72, type: 'sine', vol: 0.088, at: 0.11 }, // C6
        { f: 1318.5, d: 0.64, type: 'sine', vol: 0.052, at: 0.135 }, // E6
        { f: 2093.0, d: 0.58, type: 'sine', vol: 0.038, at: 0.16 }, // C7 sparkle
        { f: 261.63, d: 0.68, type: 'sawtooth', vol: 0.036, at: 0.04 }, // Rich warm C4 brass bed
      );
    }

    const noises: NoiseSpec[] = [
      { d: 0.032, vol: 0.068, filter: 'highpass', freq: headshot ? 4200 : 3200, q: 1.8, at: 0.005 },
    ];
    if (isAce) {
      noises.push({ d: 0.24, vol: 0.055, filter: 'bandpass', freq: 2400, freqTo: 4800, q: 1.4, at: 0.04 });
    }

    this.playSynth(tones, noises);
  }

  /**
   * Subtle crisp surface footsteps for Ascent cobblestone, wooden mid planks & Sage ice.
   */
  public playFootstep(surface: ValFootstepSurface): void {
    switch (surface) {
      case 'stone':
        this.playSynth(
          [{ f: 190, to: 75, d: 0.036, type: 'sine', vol: 0.036 }],
          [
            { d: 0.028, vol: 0.048, filter: 'bandpass', freq: 1180, q: 1.6 },
            { d: 0.016, vol: 0.028, filter: 'highpass', freq: 2600, q: 1.2 },
          ],
          0.08,
        );
        return;

      case 'wood':
        this.playSynth(
          [
            { f: 155, to: 68, d: 0.055, type: 'triangle', vol: 0.052 },
            { f: 340, to: 180, d: 0.032, type: 'sine', vol: 0.034 },
          ],
          [{ d: 0.034, vol: 0.038, filter: 'lowpass', freq: 680, q: 1.1 }],
          0.07,
        );
        return;

      case 'ice':
        this.playSynth(
          [
            { f: 2240, to: 1420, d: 0.042, type: 'sine', vol: 0.026 },
            { f: 3480, to: 2150, d: 0.035, type: 'triangle', vol: 0.02, at: 0.014 },
          ],
          [
            { d: 0.048, vol: 0.052, filter: 'highpass', freq: 3800, q: 1.5 },
            { d: 0.036, vol: 0.036, filter: 'bandpass', freq: 2650, q: 2.2, at: 0.012 },
          ],
          0.09,
        );
        return;
    }
  }

  /**
   * Authentic Agent ability soundscapes covering all 8 agents × 4 slots + tactical event cues.
   */
  public playAbility(agent: ValAgentId, kind: ValAbilityAudioKind): void {
    // Explicit transient/effect sound kinds first
    switch (kind) {
      case 'flash':
        // Phoenix Curveball sharp blinding pop + gentle decaying tinnitus ring
        this.playSynth(
          [
            { f: 2793, to: 2217, d: 0.42, type: 'sine', vol: 0.068, at: 0.016 },
            { f: 4186, to: 3650, d: 0.34, type: 'sine', vol: 0.042, at: 0.02 },
            { f: 520, to: 140, d: 0.09, type: 'triangle', vol: 0.075 },
          ],
          [
            { d: 0.048, vol: 0.135, filter: 'highpass', freq: 2600, q: 0.85 },
            { d: 0.18, vol: 0.068, filter: 'bandpass', freq: 1900, freqTo: 900, q: 1.2, at: 0.02 },
          ],
        );
        return;

      case 'smoke':
        if (agent === 'brimstone') {
          this.playAbility('brimstone', 'brim_sky_smoke');
          return;
        }
        if (agent === 'omen') {
          // Omen deep hollow void Dark Cover bloom
          this.playSynth(
            [
              { f: 185, to: 52, d: 0.34, type: 'sine', vol: 0.095 },
              { f: 112, to: 44, d: 0.38, type: 'triangle', vol: 0.064, at: 0.035 },
              { f: 340, to: 120, d: 0.28, type: 'sine', vol: 0.034, at: 0.05 },
            ],
            [{ d: 0.28, vol: 0.092, filter: 'lowpass', freq: 720, freqTo: 240, q: 1.1, at: 0.01 }],
          );
        } else {
          // Jett crisp airy Cloudburst puff
          this.playSynth(
            [{ f: 360, to: 115, d: 0.18, type: 'sine', vol: 0.065 }],
            [
              { d: 0.19, vol: 0.095, filter: 'bandpass', freq: 1350, freqTo: 520, q: 0.9 },
              { d: 0.12, vol: 0.055, filter: 'highpass', freq: 2400, q: 1.0, at: 0.02 },
            ],
          );
        }
        return;

      case 'omen_tp_start':
        // Deep menacing 0.85s rising shadow-void suction & ghostly metallic rip!
        this.playSynth(
          [
            { f: 58, to: 175, d: 0.84, type: 'sine', vol: 0.11, attack: 0.18 },
            { f: 112, to: 335, d: 0.82, type: 'sawtooth', vol: 0.052, attack: 0.22 },
            { f: 286, to: 590, d: 0.78, type: 'triangle', vol: 0.042, at: 0.05, attack: 0.2, detune: -14 },
            { f: 418, to: 880, d: 0.62, type: 'sine', vol: 0.028, at: 0.18, attack: 0.18, detune: 11 },
            // Final ghostly metallic rip transient at end of wind-up
            { f: 1380, to: 210, d: 0.13, type: 'sawtooth', vol: 0.072, at: 0.72 },
            { f: 2480, to: 620, d: 0.11, type: 'triangle', vol: 0.045, at: 0.74 },
          ],
          [
            {
              d: 0.82,
              vol: 0.095,
              filter: 'bandpass',
              freq: 220,
              freqTo: 1550,
              q: 1.8,
              attack: 0.22,
            },
            {
              d: 0.16,
              vol: 0.125,
              filter: 'highpass',
              freq: 2200,
              freqTo: 950,
              q: 1.4,
              at: 0.71,
            },
          ],
        );
        return;

      case 'omen_tp_arrive':
        // Subtle ghostly whisper-pop arrival materialize
        this.playSynth(
          [
            { f: 195, to: 68, d: 0.18, type: 'sine', vol: 0.058, attack: 0.012 },
            { f: 640, to: 290, d: 0.22, type: 'sine', vol: 0.03, at: 0.015, attack: 0.02 },
            { f: 1180, to: 520, d: 0.15, type: 'triangle', vol: 0.018, at: 0.02, detune: -9 },
          ],
          [
            {
              d: 0.22,
              vol: 0.056,
              filter: 'bandpass',
              freq: 1050,
              freqTo: 360,
              q: 2.0,
              attack: 0.02,
            },
          ],
        );
        return;

      case 'reyna_leer':
        // Eerie piercing crystalline purple eye chime + ominous sub-hum
        this.playSynth(
          [
            { f: 92, to: 62, d: 0.48, type: 'sine', vol: 0.095, attack: 0.04 },
            { f: 184, to: 124, d: 0.44, type: 'sawtooth', vol: 0.04, attack: 0.05 },
            { f: 1396.9, to: 1568, d: 0.36, type: 'sine', vol: 0.068, at: 0.015 },
            { f: 2093, to: 2349.3, d: 0.34, type: 'triangle', vol: 0.052, at: 0.025, detune: 9 },
            { f: 3136, to: 2793.8, d: 0.28, type: 'sine', vol: 0.034, at: 0.04, detune: -7 },
          ],
          [
            { d: 0.28, vol: 0.068, filter: 'highpass', freq: 3400, q: 1.9, at: 0.01 },
            { d: 0.32, vol: 0.052, filter: 'bandpass', freq: 1800, freqTo: 920, q: 1.6, at: 0.03 },
          ],
        );
        return;

      case 'reyna_devour':
        // Rising harmonic soul-siphon beam hum
        this.playSynth(
          [
            { f: 220, to: 440, d: 0.56, type: 'sine', vol: 0.075, attack: 0.08 },
            { f: 329.63, to: 659.25, d: 0.54, type: 'triangle', vol: 0.052, at: 0.03, attack: 0.08 },
            { f: 554.37, to: 880, d: 0.5, type: 'sine', vol: 0.044, at: 0.06, attack: 0.09, detune: 6 },
            { f: 1108.7, to: 1480, d: 0.42, type: 'sine', vol: 0.028, at: 0.12, attack: 0.08 },
          ],
          [
            {
              d: 0.52,
              vol: 0.068,
              filter: 'bandpass',
              freq: 620,
              freqTo: 2250,
              q: 2.1,
              attack: 0.08,
            },
          ],
        );
        return;

      case 'reyna_dismiss':
        // Ethereal hollow phase-shift whoosh
        this.playSynth(
          [
            { f: 780, to: 210, d: 0.16, type: 'sine', vol: 0.072 },
            { f: 240, to: 520, d: 0.24, type: 'triangle', vol: 0.056, at: 0.08, detune: -11 },
            { f: 1175, to: 490, d: 0.28, type: 'sine', vol: 0.042, at: 0.04, detune: 8 },
            { f: 138, to: 72, d: 0.26, type: 'sine', vol: 0.068 },
          ],
          [
            { d: 0.28, vol: 0.095, filter: 'bandpass', freq: 2550, freqTo: 640, q: 1.75 },
            { d: 0.2, vol: 0.058, filter: 'highpass', freq: 3200, q: 1.4, at: 0.04 },
          ],
        );
        return;

      case 'reyna_empress':
        // Intense chilling dark harmonic laugh/surge chord
        this.playSynth(
          [
            // Deep sovereign impact drop
            { f: 110, to: 42, d: 0.62, type: 'sine', vol: 0.135 },
            { f: 164.81, to: 69.3, d: 0.56, type: 'sawtooth', vol: 0.068 },
            // Chilling descending vocal-formant dark laugh bursts (ha-ha-ha-ha!)
            { f: 784, to: 622.25, d: 0.09, type: 'triangle', vol: 0.062, at: 0.04 },
            { f: 659.25, to: 523.25, d: 0.09, type: 'triangle', vol: 0.066, at: 0.14 },
            { f: 587.33, to: 466.16, d: 0.1, type: 'triangle', vol: 0.068, at: 0.24 },
            { f: 493.88, to: 369.99, d: 0.16, type: 'sawtooth', vol: 0.052, at: 0.35 },
            // Dark violet dissonant power surge chord
            { f: 220, d: 0.64, type: 'sawtooth', vol: 0.052, at: 0.18 },
            { f: 261.63, d: 0.62, type: 'triangle', vol: 0.058, at: 0.2, detune: -6 },
            { f: 311.13, d: 0.6, type: 'sine', vol: 0.058, at: 0.22, detune: 8 },
            { f: 622.25, to: 932.33, d: 0.52, type: 'sine', vol: 0.044, at: 0.26 },
          ],
          [
            { d: 0.46, vol: 0.092, filter: 'bandpass', freq: 1150, freqTo: 2900, q: 1.5, at: 0.05 },
            { d: 0.34, vol: 0.072, filter: 'highpass', freq: 3400, q: 1.4, at: 0.24 },
          ],
        );
        return;

      case 'brim_stim':
        // Crisp electronic tactical beacon drop + double confirmation beep
        this.playSynth(
          [
            // Canister metallic drop thud
            { f: 250, to: 76, d: 0.095, type: 'triangle', vol: 0.092 },
            { f: 540, to: 210, d: 0.055, type: 'sine', vol: 0.058 },
            // Military tech double confirmation beep
            { f: 1318.51, d: 0.055, type: 'sine', vol: 0.072, at: 0.1 },
            { f: 1760, d: 0.08, type: 'sine', vol: 0.078, at: 0.18 },
            // Subtle stim field activation pulse
            { f: 440, to: 659.25, d: 0.22, type: 'triangle', vol: 0.044, at: 0.19 },
          ],
          [
            { d: 0.055, vol: 0.095, filter: 'bandpass', freq: 1450, q: 1.5 },
            { d: 0.045, vol: 0.055, filter: 'highpass', freq: 3200, q: 2.0, at: 0.1 },
          ],
        );
        return;

      case 'brim_sky_smoke':
        // Deep atmospheric descending rocket whistle + heavy tactical smoke boom
        this.playSynth(
          [
            // Descending orbital rocket whistle
            { f: 2240, to: 360, d: 0.4, type: 'sine', vol: 0.052, attack: 0.03 },
            { f: 1120, to: 210, d: 0.38, type: 'triangle', vol: 0.036, at: 0.02 },
            // Heavy tactical smoke canister boom on impact
            { f: 138, to: 36, d: 0.36, type: 'sine', vol: 0.135, at: 0.37 },
            { f: 210, to: 52, d: 0.28, type: 'sawtooth', vol: 0.068, at: 0.37 },
          ],
          [
            { d: 0.39, vol: 0.072, filter: 'bandpass', freq: 2750, freqTo: 520, q: 2.2 },
            { d: 0.36, vol: 0.13, filter: 'lowpass', freq: 920, freqTo: 240, q: 0.9, at: 0.37 },
            { d: 0.28, vol: 0.082, filter: 'bandpass', freq: 1450, freqTo: 480, q: 1.0, at: 0.39 },
          ],
        );
        return;

      case 'brim_orbital':
        // Iconic sky-splitting warning whine -> massive earth-shaking orbital laser roar!
        this.playSynth(
          [
            // Stage 1: Sky-splitting orbital target lock & charge whine (0.0s -> 0.54s)
            { f: 340, to: 1960, d: 0.52, type: 'sawtooth', vol: 0.068, attack: 0.06 },
            { f: 680, to: 2940, d: 0.5, type: 'sine', vol: 0.058, at: 0.02, attack: 0.06 },
            { f: 1568, d: 0.06, type: 'triangle', vol: 0.058, at: 0.06 },
            { f: 1760, d: 0.06, type: 'triangle', vol: 0.062, at: 0.2 },
            { f: 2093, d: 0.08, type: 'triangle', vol: 0.068, at: 0.34 },
            // Stage 2: Earth-shaking orbital laser beam impact & sustained plasma roar (0.50s -> 1.65s)
            { f: 118, to: 26, d: 1.15, type: 'sine', vol: 0.165, at: 0.5, attack: 0.02 },
            { f: 96, to: 32, d: 1.1, type: 'sawtooth', vol: 0.105, at: 0.51, attack: 0.03 },
            { f: 480, to: 135, d: 0.98, type: 'sawtooth', vol: 0.075, at: 0.52, detune: -12 },
            { f: 1280, to: 340, d: 0.88, type: 'triangle', vol: 0.055, at: 0.54, detune: 10 },
          ],
          [
            { d: 0.48, vol: 0.072, filter: 'bandpass', freq: 900, freqTo: 3600, q: 1.8, at: 0.02 },
            { d: 1.12, vol: 0.16, filter: 'lowpass', freq: 1150, freqTo: 240, q: 0.85, at: 0.5 },
            { d: 0.95, vol: 0.12, filter: 'bandpass', freq: 2250, freqTo: 580, q: 0.95, at: 0.52 },
            { d: 0.32, vol: 0.11, filter: 'highpass', freq: 3400, q: 1.1, at: 0.5 },
          ],
        );
        return;

      case 'chamber_trap':
        // Sharp metallic sensor deploy + high-tech detection chirp
        this.playSynth(
          [
            { f: 1480, to: 620, d: 0.048, type: 'triangle', vol: 0.062 },
            { f: 380, to: 150, d: 0.065, type: 'sine', vol: 0.068, at: 0.02 },
            // High-tech twin optic chirp
            { f: 1864.66, to: 2489.02, d: 0.075, type: 'sine', vol: 0.064, at: 0.09 },
            { f: 2793.83, d: 0.095, type: 'sine', vol: 0.056, at: 0.17 },
          ],
          [
            { d: 0.035, vol: 0.078, filter: 'highpass', freq: 3400, q: 2.2 },
            { d: 0.045, vol: 0.058, filter: 'bandpass', freq: 2400, q: 2.0, at: 0.09 },
          ],
        );
        return;

      case 'chamber_tp':
        // Ultra-crisp Chamber golden finger-snap *SNAP!* + shimmering gold warp chime!
        this.playSynth(
          [
            // Dry razor-sharp finger SNAP! body transient at 0.0s
            { f: 1220, to: 320, d: 0.024, type: 'triangle', vol: 0.125, at: 0 },
            { f: 2840, to: 1380, d: 0.018, type: 'sine', vol: 0.095, at: 0 },
            // Warm golden sub-warp displacement
            { f: 290, to: 86, d: 0.24, type: 'sine', vol: 0.092, at: 0.022 },
            // Shimmering luxury French gold warp chime (sparkling major-9th bell chord)
            { f: 1046.5, d: 0.34, type: 'sine', vol: 0.064, at: 0.024 },
            { f: 1318.51, d: 0.36, type: 'triangle', vol: 0.054, at: 0.042 },
            { f: 1567.98, d: 0.38, type: 'sine', vol: 0.058, at: 0.062 },
            { f: 1975.53, d: 0.4, type: 'sine', vol: 0.048, at: 0.082, detune: 5 },
            { f: 2349.32, d: 0.42, type: 'sine', vol: 0.042, at: 0.104, detune: -4 },
          ],
          [
            // Unmistakable dry finger-snap acoustic crack
            { d: 0.018, vol: 0.165, filter: 'bandpass', freq: 2680, q: 2.6, at: 0 },
            { d: 0.014, vol: 0.125, filter: 'highpass', freq: 4400, q: 1.9, at: 0.002 },
            // Subtle gilded warp shimmer air tail
            { d: 0.24, vol: 0.062, filter: 'bandpass', freq: 3800, freqTo: 1850, q: 1.8, at: 0.03 },
          ],
        );
        return;

      case 'chamber_ult':
        // Resonant brass-gold heavy Tour De Force rifle materialization & bolt lock
        this.playSynth(
          [
            // Deep opulent gold-brass chord swell
            { f: 196, to: 146.83, d: 0.56, type: 'sawtooth', vol: 0.065, attack: 0.04 },
            { f: 587.33, d: 0.46, type: 'triangle', vol: 0.068, at: 0.02 },
            { f: 880, d: 0.5, type: 'sine', vol: 0.066, at: 0.05, detune: 5 },
            { f: 1174.66, d: 0.54, type: 'sine', vol: 0.062, at: 0.085, detune: -5 },
            { f: 1760, d: 0.48, type: 'sine', vol: 0.044, at: 0.12 },
            // Precision golden sniper bolt lock *shing-clack*
            { f: 1620, to: 2680, d: 0.055, type: 'triangle', vol: 0.054, at: 0.16 },
            { f: 2349, to: 1240, d: 0.045, type: 'triangle', vol: 0.058, at: 0.23 },
          ],
          [
            { d: 0.16, vol: 0.072, filter: 'bandpass', freq: 2800, q: 2.0, at: 0.02 },
            { d: 0.048, vol: 0.088, filter: 'highpass', freq: 3800, q: 2.4, at: 0.16 },
            { d: 0.04, vol: 0.082, filter: 'bandpass', freq: 3100, q: 2.5, at: 0.23 },
          ],
        );
        return;

      case 'bow_draw':
        // Taut holographic bowstring tension creak
        this.playSynth(
          [
            { f: 165, to: 495, d: 0.36, type: 'triangle', vol: 0.058, attack: 0.06 },
            { f: 540, to: 1220, d: 0.34, type: 'sine', vol: 0.042, at: 0.02, attack: 0.07, detune: 6 },
            { f: 980, to: 1680, d: 0.28, type: 'sine', vol: 0.024, at: 0.08, attack: 0.06 },
          ],
          [
            {
              d: 0.34,
              vol: 0.054,
              filter: 'bandpass',
              freq: 1550,
              freqTo: 2950,
              q: 3.2,
              attack: 0.05,
            },
          ],
        );
        return;

      case 'ice_break':
        // Sparkling crystalline glass/ice wall shatter
        this.playSynth(
          [
            { f: 2489, to: 980, d: 0.12, type: 'triangle', vol: 0.068 },
            { f: 3729, to: 1620, d: 0.11, type: 'sine', vol: 0.052, at: 0.022 },
            { f: 1865, to: 680, d: 0.14, type: 'sine', vol: 0.048, at: 0.045 },
          ],
          [
            { d: 0.16, vol: 0.11, filter: 'highpass', freq: 3600, q: 1.1 },
            { d: 0.12, vol: 0.072, filter: 'bandpass', freq: 2100, q: 1.6, at: 0.02 },
          ],
        );
        return;

      case 'recon_ping':
        // Iconic Sova Recon Bolt radar sonar pulse
        this.playSynth([
          { f: 880, to: 1760, d: 0.19, type: 'sine', vol: 0.072 },
          { f: 1760, to: 1318, d: 0.24, type: 'sine', vol: 0.052, at: 0.11 },
          { f: 2637, to: 2217, d: 0.18, type: 'triangle', vol: 0.024, at: 0.12 },
        ]);
        return;

      case 'shock':
        // Sova Shock Bolt electric arc blast
        this.playSynth(
          [
            { f: 680, to: 98, d: 0.22, type: 'sawtooth', vol: 0.088 },
            { f: 2480, to: 420, d: 0.16, type: 'square', vol: 0.046 },
            { f: 135, to: 44, d: 0.24, type: 'sine', vol: 0.095 },
          ],
          [{ d: 0.18, vol: 0.105, filter: 'bandpass', freq: 2600, freqTo: 900, q: 1.15 }],
        );
        return;

      case 'tp':
        // Omen Shrouded Step / Ult dark phase teleport
        this.playSynth(
          [
            { f: 148, to: 520, d: 0.19, type: 'sine', vol: 0.078 },
            { f: 520, to: 96, d: 0.24, type: 'triangle', vol: 0.072, at: 0.14 },
            { f: 220, to: 72, d: 0.26, type: 'sawtooth', vol: 0.034, at: 0.15 },
          ],
          [{ d: 0.26, vol: 0.072, filter: 'bandpass', freq: 920, freqTo: 420, q: 1.6, at: 0.04 }],
        );
        return;

      case 'heal':
        // Sage serene Healing Orb jade chime
        this.playSynth([
          { f: 523.25, d: 0.18, type: 'sine', vol: 0.058, at: 0 },
          { f: 659.25, d: 0.22, type: 'sine', vol: 0.062, at: 0.07 },
          { f: 1046.5, d: 0.32, type: 'sine', vol: 0.068, at: 0.14 },
          { f: 1567.98, d: 0.28, type: 'triangle', vol: 0.028, at: 0.19 },
        ]);
        return;

      case 'resurrect':
        // Sage majestic emerald Resurrection revival chord + resonant sub-bloom
        this.playSynth(
          [
            { f: 130.8, to: 196, d: 0.52, type: 'sine', vol: 0.095, at: 0 },
            { f: 523.25, d: 0.36, type: 'triangle', vol: 0.065, at: 0.04 },
            { f: 659.25, d: 0.42, type: 'sine', vol: 0.068, at: 0.11 },
            { f: 783.99, d: 0.46, type: 'sine', vol: 0.068, at: 0.18 },
            { f: 1046.5, d: 0.56, type: 'sine', vol: 0.08, at: 0.25 },
            { f: 1567.98, d: 0.52, type: 'sine', vol: 0.045, at: 0.3 },
          ],
          [{ d: 0.35, vol: 0.058, filter: 'highpass', freq: 3200, q: 1.4, at: 0.08 }],
        );
        return;

      case 'hunters_beam':
        // Sova Hunter's Fury piercing orbital energy beam roar
        this.playSynth(
          [
            { f: 120, to: 38, d: 0.44, type: 'sawtooth', vol: 0.115 },
            { f: 340, to: 880, d: 0.12, type: 'triangle', vol: 0.075 },
            { f: 980, to: 210, d: 0.36, type: 'sawtooth', vol: 0.068, at: 0.06 },
            { f: 1960, to: 620, d: 0.32, type: 'sine', vol: 0.052, at: 0.08 },
          ],
          [
            { d: 0.38, vol: 0.13, filter: 'bandpass', freq: 1850, freqTo: 480, q: 0.9 },
            { d: 0.26, vol: 0.085, filter: 'highpass', freq: 3400, q: 1.2, at: 0.03 },
          ],
        );
        return;

      default:
        break;
    }

    // Per-Agent slot cast cues (C / Q / E / X)
    if (agent === 'jett') {
      if (kind === 'C') {
        this.playAbility('jett', 'smoke');
        return;
      }
      if (kind === 'Q') {
        // Updraft upward vertical wind surge
        this.playSynth(
          [
            { f: 240, to: 920, d: 0.18, type: 'sine', vol: 0.068 },
            { f: 480, to: 1480, d: 0.16, type: 'triangle', vol: 0.038, at: 0.02 },
          ],
          [{ d: 0.22, vol: 0.092, filter: 'bandpass', freq: 950, freqTo: 2900, q: 1.2 }],
        );
        return;
      }
      if (kind === 'E') {
        // Tailwind razor-fast horizontal wind dash
        this.playSynth(
          [
            { f: 320, to: 1120, d: 0.12, type: 'sine', vol: 0.064 },
            { f: 880, to: 360, d: 0.14, type: 'triangle', vol: 0.046, at: 0.04 },
          ],
          [
            { d: 0.16, vol: 0.105, filter: 'bandpass', freq: 2100, freqTo: 950, q: 1.1 },
            { d: 0.11, vol: 0.062, filter: 'highpass', freq: 3400, q: 1.2, at: 0.02 },
          ],
        );
        return;
      }
      // X: Blade Storm kunai fan metallic chime
      this.playSynth(
        [
          { f: 1568, d: 0.18, type: 'sine', vol: 0.054, at: 0 },
          { f: 2093, d: 0.2, type: 'sine', vol: 0.056, at: 0.04 },
          { f: 2637, d: 0.24, type: 'triangle', vol: 0.048, at: 0.08 },
          { f: 3136, d: 0.28, type: 'sine', vol: 0.044, at: 0.12 },
        ],
        [{ d: 0.14, vol: 0.062, filter: 'highpass', freq: 4200, q: 1.8, at: 0.02 }],
      );
      return;
    }

    if (agent === 'phoenix') {
      if (kind === 'Q') {
        // Curveball cast snap + curving whistle
        this.playSynth(
          [{ f: 780, to: 1960, d: 0.12, type: 'sine', vol: 0.058 }],
          [{ d: 0.1, vol: 0.068, filter: 'bandpass', freq: 2200, q: 1.6 }],
        );
        return;
      }
      if (kind === 'X') {
        // Run It Back dramatic fiery rebirth surge
        this.playSynth(
          [
            { f: 140, to: 440, d: 0.32, type: 'sawtooth', vol: 0.072 },
            { f: 330, to: 880, d: 0.28, type: 'triangle', vol: 0.064, at: 0.06 },
            { f: 659, d: 0.34, type: 'sine', vol: 0.052, at: 0.14 },
          ],
          [{ d: 0.32, vol: 0.095, filter: 'bandpass', freq: 1100, freqTo: 2800, q: 1.0 }],
        );
        return;
      }
      // C (Blaze) / E (Hot Hands): fiery ignition crackle
      this.playSynth(
        [
          { f: 290, to: 82, d: 0.24, type: 'sawtooth', vol: 0.062 },
          { f: 760, to: 220, d: 0.15, type: 'triangle', vol: 0.048, at: 0.02 },
        ],
        [
          { d: 0.24, vol: 0.105, filter: 'bandpass', freq: 1380, freqTo: 620, q: 0.9 },
          { d: 0.18, vol: 0.058, filter: 'highpass', freq: 3400, q: 1.3, at: 0.04 },
        ],
      );
      return;
    }

    if (agent === 'omen') {
      if (kind === 'Q') {
        // Eerie Paranoia shadow nearsight wave
        this.playSynth(
          [
            { f: 218, to: 62, d: 0.4, type: 'sawtooth', vol: 0.072 },
            { f: 326, to: 88, d: 0.36, type: 'sine', vol: 0.074, at: 0.04 },
            { f: 110, to: 42, d: 0.42, type: 'triangle', vol: 0.068 },
          ],
          [{ d: 0.3, vol: 0.092, filter: 'bandpass', freq: 640, freqTo: 240, q: 1.5 }],
        );
        return;
      }
      if (kind === 'E') {
        this.playAbility('omen', 'smoke');
        return;
      }
      if (kind === 'C') {
        // Shrouded Step 0.85s rising shadow-void rip wind-up
        this.playAbility('omen', 'omen_tp_start');
        return;
      }
      // X (From The Shadows)
      this.playAbility('omen', 'tp');
      return;
    }

    if (agent === 'sova') {
      if (kind === 'C') {
        // Owl Drone mechanical launch whir + scan chirp
        this.playSynth(
          [
            { f: 320, to: 740, d: 0.16, type: 'triangle', vol: 0.056 },
            { f: 1175, to: 1760, d: 0.12, type: 'sine', vol: 0.052, at: 0.11 },
          ],
          [{ d: 0.15, vol: 0.062, filter: 'bandpass', freq: 1850, q: 1.6 }],
        );
        return;
      }
      if (kind === 'Q') {
        this.playAbility('sova', 'shock');
        return;
      }
      if (kind === 'E') {
        // Bow twang + sonar arrow release
        this.playSynth(
          [
            { f: 420, to: 165, d: 0.12, type: 'triangle', vol: 0.068 },
            { f: 980, to: 1568, d: 0.14, type: 'sine', vol: 0.048, at: 0.04 },
          ],
          [{ d: 0.07, vol: 0.058, filter: 'highpass', freq: 2400, q: 1.4 }],
        );
        return;
      }
      this.playAbility('sova', 'hunters_beam');
      return;
    }

    if (agent === 'sage') {
      if (kind === 'C') {
        // Barrier Orb crystalline ice wall raise
        this.playSynth(
          [
            { f: 523.25, to: 1046.5, d: 0.26, type: 'triangle', vol: 0.068 },
            { f: 783.99, to: 1567.98, d: 0.28, type: 'sine', vol: 0.058, at: 0.05 },
            { f: 185, to: 88, d: 0.24, type: 'sine', vol: 0.072 },
          ],
          [{ d: 0.22, vol: 0.078, filter: 'highpass', freq: 3100, q: 1.4, at: 0.02 }],
        );
        return;
      }
      if (kind === 'Q') {
        // Slow Orb frosty crystalline shatter field
        this.playSynth(
          [
            { f: 1480, to: 880, d: 0.18, type: 'sine', vol: 0.058 },
            { f: 2217, to: 1318, d: 0.22, type: 'triangle', vol: 0.044, at: 0.04 },
          ],
          [{ d: 0.18, vol: 0.082, filter: 'highpass', freq: 3400, q: 1.5 }],
        );
        return;
      }
      if (kind === 'E') {
        this.playAbility('sage', 'heal');
        return;
      }
      this.playAbility('sage', 'resurrect');
      return;
    }

    if (agent === 'reyna') {
      if (kind === 'C') {
        this.playAbility('reyna', 'reyna_leer');
        return;
      }
      if (kind === 'Q') {
        this.playAbility('reyna', 'reyna_devour');
        return;
      }
      if (kind === 'E') {
        this.playAbility('reyna', 'reyna_dismiss');
        return;
      }
      this.playAbility('reyna', 'reyna_empress');
      return;
    }

    if (agent === 'brimstone') {
      if (kind === 'C') {
        this.playAbility('brimstone', 'brim_stim');
        return;
      }
      if (kind === 'Q') {
        // Incendiary grenade launcher hollow *thoomp* + fiery ignition hiss
        this.playSynth(
          [
            { f: 190, to: 64, d: 0.16, type: 'sine', vol: 0.105 },
            { f: 420, to: 140, d: 0.12, type: 'triangle', vol: 0.062 },
            { f: 860, to: 260, d: 0.14, type: 'sawtooth', vol: 0.044, at: 0.05 },
          ],
          [
            { d: 0.11, vol: 0.105, filter: 'bandpass', freq: 1120, freqTo: 480, q: 1.1 },
            { d: 0.18, vol: 0.072, filter: 'highpass', freq: 2900, q: 1.2, at: 0.06 },
          ],
        );
        return;
      }
      if (kind === 'E') {
        this.playAbility('brimstone', 'brim_sky_smoke');
        return;
      }
      this.playAbility('brimstone', 'brim_orbital');
      return;
    }

    // Chamber
    if (kind === 'C') {
      this.playAbility('chamber', 'chamber_trap');
      return;
    }
    if (kind === 'Q') {
      // Headhunter gilded heavy pistol draw chime
      this.playSynth(
        [
          { f: 987.77, to: 1479.98, d: 0.08, type: 'triangle', vol: 0.058 },
          { f: 1975.53, d: 0.16, type: 'sine', vol: 0.048, at: 0.045 },
          { f: 2637, d: 0.14, type: 'sine', vol: 0.032, at: 0.06 },
        ],
        [{ d: 0.04, vol: 0.068, filter: 'highpass', freq: 3600, q: 2.3 }],
      );
      return;
    }
    if (kind === 'E') {
      this.playAbility('chamber', 'chamber_tp');
      return;
    }
    this.playAbility('chamber', 'chamber_ult');
  }

  /**
   * Authentic VALORANT accelerating Spike pulse beep (pitch & brightness scale with urgency 0 -> 3).
   */
  public playSpikeBeep(urgency: 0 | 1 | 2 | 3): void {
    const freqMap: Record<0 | 1 | 2 | 3, number> = {
      0: 1396.91,
      1: 1480.0,
      2: 1661.22,
      3: 1975.53,
    };
    const durMap: Record<0 | 1 | 2 | 3, number> = {
      0: 0.075,
      1: 0.068,
      2: 0.058,
      3: 0.048,
    };
    const base = freqMap[urgency];
    const dur = durMap[urgency];

    this.playSynth([
      { f: base, d: dur, type: 'sine', vol: 0.068 + urgency * 0.008 },
      { f: base * 2, d: dur * 0.85, type: 'triangle', vol: 0.028 + urgency * 0.005 },
      ...(urgency >= 2
        ? [{ f: base * 1.5, d: dur * 0.65, type: 'sine' as OscillatorType, vol: 0.022, at: 0.01 }]
        : []),
    ]);
  }

  /**
   * Spike lifecycle events: keypad arming, planted boom, defuse tap, half-defuse ping, defused & detonation!
   */
  public playSpikeEvent(kind: ValSpikeEventAudioKind): void {
    switch (kind) {
      case 'plant_start':
        // Fast 4-digit Spike keypad arming tones
        this.playSynth([
          { f: 1175, d: 0.045, type: 'triangle', vol: 0.05, at: 0 },
          { f: 1397, d: 0.045, type: 'triangle', vol: 0.05, at: 0.06 },
          { f: 1568, d: 0.045, type: 'triangle', vol: 0.052, at: 0.12 },
          { f: 1976, d: 0.065, type: 'sine', vol: 0.058, at: 0.18 },
        ]);
        return;

      case 'planted':
        // Heavy radianite lock-in bass thump + armed confirmation chime
        this.playSynth(
          [
            { f: 140, to: 42, d: 0.28, type: 'sine', vol: 0.12 },
            { f: 740, d: 0.09, type: 'triangle', vol: 0.062, at: 0 },
            { f: 987.77, d: 0.09, type: 'triangle', vol: 0.064, at: 0.085 },
            { f: 1480, d: 0.28, type: 'sine', vol: 0.078, at: 0.17 },
          ],
          [{ d: 0.14, vol: 0.065, filter: 'lowpass', freq: 620, q: 1.0 }],
        );
        return;

      case 'defuse_start':
        // Cool diagnostic wire-tap hum sweep
        this.playSynth([
          { f: 587, to: 1175, d: 0.11, type: 'sine', vol: 0.052, at: 0 },
          { f: 1175, to: 880, d: 0.12, type: 'triangle', vol: 0.044, at: 0.09 },
        ]);
        return;

      case 'defuse_half':
        // Crisp 50% defuse checkpoint confirmation ping
        this.playSynth([
          { f: 1046.5, d: 0.085, type: 'sine', vol: 0.062, at: 0 },
          { f: 1567.98, d: 0.14, type: 'sine', vol: 0.068, at: 0.07 },
        ]);
        return;

      case 'defused':
        // Triumphant relieving harmonic defuse chord
        this.playSynth([
          { f: 587.33, d: 0.16, type: 'sine', vol: 0.064, at: 0 },
          { f: 880.0, d: 0.2, type: 'sine', vol: 0.068, at: 0.08 },
          { f: 1174.66, d: 0.26, type: 'triangle', vol: 0.068, at: 0.16 },
          { f: 1760.0, d: 0.4, type: 'sine', vol: 0.076, at: 0.24 },
        ]);
        return;

      case 'detonate':
        // Earth-shaking Radianite implosion -> dark bass shockwave -> shimmering wave
        this.playSynth(
          [
            { f: 340, to: 65, d: 0.16, type: 'sawtooth', vol: 0.085, at: 0 },
            { f: 115, to: 26, d: 0.65, type: 'sine', vol: 0.16, at: 0.12 },
            { f: 180, to: 38, d: 0.54, type: 'sawtooth', vol: 0.095, at: 0.12 },
            { f: 620, to: 95, d: 0.42, type: 'triangle', vol: 0.065, at: 0.14 },
          ],
          [
            { d: 0.52, vol: 0.16, filter: 'lowpass', freq: 950, freqTo: 180, q: 0.9, at: 0.12 },
            { d: 0.34, vol: 0.095, filter: 'bandpass', freq: 1800, freqTo: 420, q: 1.0, at: 0.14 },
          ],
        );
        return;
    }
  }

  /**
   * Tactical VALORANT UI, economy, lock-in, barrier drop & round/match stings.
   */
  public playUi(kind: ValUiAudioKind): void {
    switch (kind) {
      case 'buy':
        this.playSynth(
          [
            { f: 980, to: 1480, d: 0.052, type: 'triangle', vol: 0.056 },
            { f: 1480, d: 0.09, type: 'sine', vol: 0.052, at: 0.045 },
          ],
          [{ d: 0.022, vol: 0.048, filter: 'highpass', freq: 3400, q: 2.0 }],
        );
        return;

      case 'sell':
        this.playSynth([
          { f: 1120, to: 680, d: 0.055, type: 'triangle', vol: 0.048 },
          { f: 680, to: 520, d: 0.065, type: 'sine', vol: 0.04, at: 0.04 },
        ]);
        return;

      case 'hover':
        this.playSynth([{ f: 1420, to: 1620, d: 0.022, type: 'sine', vol: 0.02 }]);
        return;

      case 'lock_in':
        // Iconic dramatic VALORANT Agent Lock-In bass slam + bright steel lock chime
        this.playSynth(
          [
            { f: 135, to: 38, d: 0.3, type: 'sine', vol: 0.125 },
            { f: 261.63, to: 196, d: 0.24, type: 'sawtooth', vol: 0.052 },
            { f: 1046.5, d: 0.22, type: 'triangle', vol: 0.068, at: 0.03 },
            { f: 1567.98, d: 0.34, type: 'sine', vol: 0.072, at: 0.085 },
          ],
          [{ d: 0.09, vol: 0.082, filter: 'highpass', freq: 2800, q: 1.6, at: 0.02 }],
        );
        return;

      case 'barrier_drop':
        // Translucent energy buy-barrier powering down + crisp dissolve whoosh
        this.playSynth(
          [
            { f: 460, to: 150, d: 0.32, type: 'sawtooth', vol: 0.058 },
            { f: 920, to: 310, d: 0.28, type: 'triangle', vol: 0.054, at: 0.02 },
            { f: 1380, to: 620, d: 0.22, type: 'sine', vol: 0.036, at: 0.04 },
          ],
          [{ d: 0.24, vol: 0.078, filter: 'lowpass', freq: 1400, freqTo: 320, q: 1.1 }],
        );
        return;

      case 'round_win':
        // Bold crisp ascending VALORANT victory synth/brass sting
        this.playSynth([
          { f: 261.63, d: 0.42, type: 'triangle', vol: 0.055, at: 0 },
          { f: 523.25, d: 0.2, type: 'triangle', vol: 0.068, at: 0 },
          { f: 659.25, d: 0.22, type: 'triangle', vol: 0.07, at: 0.09 },
          { f: 783.99, d: 0.26, type: 'sine', vol: 0.074, at: 0.18 },
          { f: 1046.5, d: 0.44, type: 'sine', vol: 0.082, at: 0.27 },
        ]);
        return;

      case 'round_lose':
        // Somber descending tactical minor cadence
        this.playSynth([
          { f: 392.0, d: 0.24, type: 'triangle', vol: 0.064, at: 0 },
          { f: 349.23, d: 0.24, type: 'triangle', vol: 0.062, at: 0.14 },
          { f: 311.13, d: 0.42, type: 'sawtooth', vol: 0.045, at: 0.28 },
          { f: 155.56, d: 0.45, type: 'sine', vol: 0.075, at: 0.28 },
        ]);
        return;

      case 'match_win':
        // Grand esports championship fanfare
        this.playSynth([
          { f: 261.63, d: 0.65, type: 'triangle', vol: 0.062, at: 0 },
          { f: 523.25, d: 0.22, type: 'triangle', vol: 0.072, at: 0 },
          { f: 659.25, d: 0.22, type: 'triangle', vol: 0.074, at: 0.11 },
          { f: 783.99, d: 0.26, type: 'triangle', vol: 0.078, at: 0.22 },
          { f: 1046.5, d: 0.6, type: 'sine', vol: 0.09, at: 0.34 },
          { f: 1318.51, d: 0.55, type: 'sine', vol: 0.056, at: 0.39 },
          { f: 1567.98, d: 0.58, type: 'sine', vol: 0.048, at: 0.44 },
        ]);
        return;

      case 'match_lose':
        // Dramatic resolved defeat cadence
        this.playSynth([
          { f: 440.0, d: 0.28, type: 'triangle', vol: 0.064, at: 0 },
          { f: 392.0, d: 0.28, type: 'triangle', vol: 0.062, at: 0.18 },
          { f: 329.63, d: 0.32, type: 'triangle', vol: 0.06, at: 0.36 },
          { f: 261.63, d: 0.56, type: 'sawtooth', vol: 0.044, at: 0.54 },
          { f: 130.81, d: 0.6, type: 'sine', vol: 0.085, at: 0.54 },
        ]);
        return;
    }
  }
}

export const valAudio = new ValorantAudioEngine();

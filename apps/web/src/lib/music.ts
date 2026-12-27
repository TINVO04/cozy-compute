import { getOrCreateAudioContext } from './sound';
import { useUi } from './store';
import { barOf, STEPS, TUNES, type Note, type Tune, type TuneId } from './tunes';

/** How loud all of it is: under the blows and the bells, never over them. */
const LOUD = 0.3;
/** So far ahead the notes are laid out, and how often somebody looks, in seconds and ms. */
const AHEAD = 0.45;
const LOOK_MS = 140;
const FADE = 1.6;

/** One tune while it sounds: everything it plays goes through one door that can be closed slowly. */
class Player {
  private readonly out: GainNode;
  private readonly tone: BiquadFilterNode;
  private readonly far: GainNode;
  private bar = 0;
  private nextBar: number;
  private closing = false;

  constructor(
    private readonly audio: BaseAudioContext,
    readonly id: string,
    private readonly tune: Tune,
    to: AudioNode,
    public fight: boolean,
  ) {
    const now = audio.currentTime;
    this.out = audio.createGain();
    this.out.gain.setValueAtTime(0.0001, now);
    this.out.gain.linearRampToValueAtTime(LOUD, now + FADE);
    this.tone = audio.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = tune.dark;
    this.tone.Q.value = 0.4;
    this.tone.connect(this.out);
    // The cave answers: two echoes, darker than what woke them.
    this.far = audio.createGain();
    this.far.gain.value = 0.5;
    const beat = 60 / tune.beat;
    for (const [late, keeps] of [
      [beat * 0.75, 0.34],
      [beat * 1.5, 0.2],
    ] as const) {
      const wait = audio.createDelay(3);
      wait.delayTime.value = late;
      const loud = audio.createGain();
      loud.gain.value = keeps;
      const dull = audio.createBiquadFilter();
      dull.type = 'lowpass';
      dull.frequency.value = tune.dark * 0.6;
      this.far.connect(wait).connect(dull).connect(loud).connect(this.out);
    }
    this.out.connect(to);
    this.nextBar = now + 0.12;
  }

  /** Lays out the bars that are about to begin. */
  look(until = this.audio.currentTime + AHEAD): void {
    if (this.closing) return;
    // Asleep for a while: goes on from here instead of playing everything that was missed at once.
    if (this.nextBar < this.audio.currentTime - 0.2) this.nextBar = this.audio.currentTime + 0.1;
    const long = 60 / this.tune.beat / 4;
    while (this.nextBar < until) {
      for (const note of barOf(this.tune, this.bar, this.fight))
        this.play(note, this.nextBar + note.at * long, long);
      this.nextBar += long * STEPS;
      this.bar++;
    }
  }

  /** Dies away; `then` it is gone for good. */
  close(): void {
    if (this.closing) return;
    this.closing = true;
    const now = this.audio.currentTime;
    const { gain } = this.out;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(Math.max(0.0001, gain.value), now);
    gain.linearRampToValueAtTime(0.0001, now + FADE);
    setTimeout(() => this.out.disconnect(), FADE * 1000 + 200);
  }

  private voice(
    type: OscillatorType,
    pitch: number,
    at: number,
    rise: number,
    hold: number,
    loud: number,
    to: readonly AudioNode[],
  ): OscillatorNode {
    const { audio } = this;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(pitch, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(loud, at + rise);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + rise + hold);
    osc.connect(gain);
    for (const node of to) gain.connect(node);
    osc.start(at);
    osc.stop(at + rise + hold + 0.05);
    return osc;
  }

  private hiss(at: number, hold: number, loud: number, kind: BiquadFilterType, freq: number): void {
    const { audio } = this;
    const src = audio.createBufferSource();
    src.buffer = noiseOf(audio);
    const filter = audio.createBiquadFilter();
    filter.type = kind;
    filter.frequency.value = freq;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(loud, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + hold);
    src.connect(filter).connect(gain).connect(this.out);
    src.start(at);
    src.stop(at + hold);
  }

  private play({ voice, long, pitch, loud }: Note, at: number, step: number): void {
    const hold = long * step;
    const [near, both] = [[this.tone], [this.tone, this.far]] as const;
    switch (voice) {
      case 'pad': {
        // Two of them a hair apart, or it would stand as still as a doorbell.
        for (const off of [-3, 4])
          this.voice('triangle', pitch, at, hold * 0.3, hold * 0.95, loud * 0.05, near).detune.value = off;
        break;
      }
      case 'bass':
        this.voice('triangle', pitch, at, 0.012, hold * 1.5, loud * 0.24, near);
        this.voice('sine', pitch / 2, at, 0.015, hold * 1.3, loud * 0.16, near);
        break;
      case 'lead': {
        // A plucked string: bright for a moment, with a small slide up into the tone.
        const string = this.voice(
          'triangle',
          pitch,
          at,
          0.008,
          Math.max(0.35, hold * 1.1),
          loud * 0.17,
          both,
        );
        string.frequency.setValueAtTime(pitch * 0.975, at);
        string.frequency.exponentialRampToValueAtTime(pitch, at + 0.05);
        this.voice('sawtooth', pitch * 2, at, 0.004, 0.1, loud * 0.03, near);
        break;
      }
      case 'bell':
        this.voice('sine', pitch, at, 0.006, Math.max(0.8, hold * 1.6), loud * 0.17, both);
        this.voice('sine', pitch * 2.76, at, 0.004, 0.28, loud * 0.035, both);
        break;
      case 'drum':
        this.voice('sine', 118, at, 0.004, 0.24, loud * 0.27, [
          this.out,
        ]).frequency.exponentialRampToValueAtTime(44, at + 0.16);
        this.hiss(at, 0.03, loud * 0.05, 'lowpass', 900);
        break;
      case 'tick':
        this.hiss(at, 0.045, loud * 0.03, 'highpass', 5200);
        break;
      case 'clink':
        this.voice('sine', 1860, at, 0.002, 0.16, loud * 0.04, both);
        this.voice('sine', 2790, at, 0.002, 0.09, loud * 0.025, near);
    }
  }
}

const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
function noiseOf(audio: BaseAudioContext): AudioBuffer {
  const known = noises.get(audio);
  if (known) return known;
  const buffer = audio.createBuffer(1, Math.floor(audio.sampleRate * 0.3), audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  noises.set(audio, buffer);
  return buffer;
}

let wanted: { id: TuneId; fight: boolean } | null = null;
let playing: Player | null = null;
let timer: ReturnType<typeof setInterval> | undefined;

function look(): void {
  const { muted, music } = useUi.getState();
  const want = muted || !music || document.hidden ? null : wanted;
  if (playing && playing.id !== want?.id) {
    playing.close();
    playing = null;
  }
  if (!wanted) {
    clearInterval(timer);
    timer = undefined;
    return;
  }
  if (!want) return;
  try {
    const audio = getOrCreateAudioContext();
    // Not before somebody has touched the page: browsers do not let it sound sooner.
    if (!audio || audio.state !== 'running') return;
    playing ??= new Player(audio, want.id, TUNES[want.id]!, audio.destination, want.fight);
    playing.fight = want.fight;
    playing.look();
  } catch {
    // Music is a gift, not a duty.
  }
}

/** What should be heard from now on; null for silence. Asked for as often as one likes. */
export function setTune(id: TuneId | null, fight = false): void {
  wanted = id && TUNES[id] ? { id, fight } : null;
  if (wanted && !timer) timer = setInterval(look, LOOK_MS);
}

/** So many seconds of a tune, as a recording: to measure how loud it is. */
export async function recordTune(id: TuneId, seconds: number, fight: boolean): Promise<Float32Array> {
  const rate = 22_050;
  const audio = new OfflineAudioContext(1, rate * seconds, rate);
  new Player(audio, id, TUNES[id]!, audio.destination, fight).look(seconds);
  return (await audio.startRendering()).getChannelData(0);
}

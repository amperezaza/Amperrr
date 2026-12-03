import { settings } from '../core/storage';

type Wave = OscillatorType;
export type MusicTrack = 'off' | 'menu' | 'battle' | 'boss';

/** One music track: tempo, a chord progression (root note per bar, minor or major) and how busy each layer is. */
interface TrackDef {
  bpm: number;
  roots: number[]; // MIDI note of each bar's chord root
  minor: boolean[];
  kick: number[]; // 16-step patterns, 1 = hit
  snare: number[];
  hat: number[];
  bass: number[]; // offsets in semitones from the root, -1 = rest
  arp: number[]; // chord-tone index, -1 = rest
  lead: number; // 0..1 how loud the arp is
  pad: number;
}

const X = -1;
const TRACKS: Record<Exclude<MusicTrack, 'off'>, TrackDef> = {
  menu: {
    bpm: 84,
    roots: [57, 53, 60, 55], minor: [true, false, false, false],
    kick: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
    bass: [0, X, X, X, X, X, X, X, 0, X, X, X, 7, X, X, X],
    arp: [0, X, 1, X, 2, X, 1, X, 3, X, 2, X, 1, X, 2, X],
    lead: 0.5, pad: 1,
  },
  battle: {
    bpm: 118,
    roots: [50, 46, 53, 48], minor: [true, false, false, false],
    kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    hat: [1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 1],
    bass: [0, X, 0, 12, X, 0, X, 7, 0, X, 0, 12, X, 7, 10, X],
    arp: [0, 1, 2, 1, 3, 2, 1, 2, 0, 1, 2, 3, 2, 1, 2, 1],
    lead: 0.6, pad: 0.7,
  },
  boss: {
    bpm: 136,
    roots: [45, 45, 46, 44], minor: [true, true, false, true],
    kick: [1, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1, 0, 1, 1],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0],
    hat: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    bass: [0, 0, 12, 0, 0, 12, 0, 13, 0, 0, 12, 0, 7, 6, 5, 3],
    arp: [3, 2, 1, 0, 3, 2, 1, 0, 3, 2, 1, 2, 3, X, 3, X],
    lead: 0.8, pad: 0.6,
  },
};

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/**
 * All sound is synthesised with Web Audio, so the game ships with no audio files.
 * The context is created lazily on the first user gesture (browser autoplay rules).
 * Music is a small step sequencer with three original tracks (menu, battle, boss);
 * in battle the drums thin out between waves and come back when a wave starts.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxGain!: GainNode;
  private musicGain!: GainNode;
  private musicBus!: GainNode;
  private reverb!: ConvolverNode;
  private reverbSend!: GainNode;
  private noise!: AudioBuffer;
  private lastPlay = new Map<string, number>();
  private musicTimer = 0;
  private step = 0;
  private nextNoteTime = 0;
  private track: MusicTrack = 'menu';
  private pending: MusicTrack | null = null;
  private intensity = 1;

  unlock(): void {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    comp.connect(ctx.destination);
    this.sfxGain = ctx.createGain();
    this.musicGain = ctx.createGain();
    this.musicBus = ctx.createGain();
    this.sfxGain.connect(comp);
    this.musicBus.connect(this.musicGain).connect(comp);
    // A short generated room reverb gives explosions and music some space.
    this.reverb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 1.6), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; }
    this.reverb.buffer = ir;
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.25;
    this.reverbSend.connect(this.reverb).connect(comp);
    const nlen = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, nlen, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < nlen; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    this.startMusic();
  }

  applyVolumes(): void {
    if (!this.ctx) return;
    this.sfxGain.gain.value = settings.sfx * 0.55;
    this.musicGain.gain.value = settings.music * 0.3;
  }

  /** Switches the music; the change lands on the next bar so it stays in time. */
  setMusic(track: MusicTrack): void {
    if (track === this.track && this.pending === null) return;
    if (!this.ctx) { this.track = track; return; }
    this.pending = track;
  }

  /** 0 = calm (between waves), 1 = full drums (wave running). */
  setIntensity(v: number): void { this.intensity = Math.max(0, Math.min(1, v)); }

  /** Limits how often a sound can retrigger so dense fights don't clip. */
  private gate(key: string, minGap: number): boolean {
    if (!this.ctx) return false;
    const now = this.ctx.currentTime;
    if ((this.lastPlay.get(key) ?? -1) + minGap > now) return false;
    this.lastPlay.set(key, now);
    return settings.sfx > 0;
  }

  private tone(freq: number, dur: number, type: Wave, vol: number, slideTo?: number, delay = 0, out?: AudioNode, attack = 0.008, verb = 0): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out ?? this.sfxGain);
    if (verb > 0) { const s = ctx.createGain(); s.gain.value = verb; g.connect(s).connect(this.reverbSend); }
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** Filtered noise hit: lowpass for booms, highpass for hats and hisses, bandpass for snares and zaps. */
  private noiseHit(dur: number, vol: number, freq: number, opts: { type?: BiquadFilterType; q?: number; delay?: number; out?: AudioNode; sweep?: number; verb?: number; attack?: number } = {}): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + (opts.delay ?? 0);
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = opts.type ?? 'lowpass';
    f.frequency.setValueAtTime(freq, t);
    const sweep = opts.sweep ?? 0.2;
    if (sweep !== 1) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + dur);
    f.Q.value = opts.q ?? 1;
    const g = ctx.createGain();
    const a = opts.attack ?? 0;
    if (a > 0) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + a); } else g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(opts.out ?? this.sfxGain);
    if (opts.verb) { const r = ctx.createGain(); r.gain.value = opts.verb; g.connect(r).connect(this.reverbSend); }
    s.start(t, Math.random() * 0.4);
    s.stop(t + dur + 0.02);
  }

  /** Deep explosion: sub thump, noisy body and a reverb tail. `size` 0.5..2. */
  private boom(size: number, delay = 0): void {
    this.tone(90 * (1.2 - size * 0.2), 0.3 * size, 'sine', 0.55, 32, delay);
    this.noiseHit(0.45 * size, 0.42, 1400, { delay, verb: 0.6 });
    this.noiseHit(0.08, 0.25, 4000, { type: 'highpass', delay });
  }

  play(name: SfxName): void {
    if (!this.ctx) return;
    switch (name) {
      // Tower shots
      case 'rifle': if (this.gate(name, 0.06)) { this.noiseHit(0.06, 0.2, 2600, { q: 2 }); this.tone(220, 0.05, 'square', 0.04, 90); } break;
      case 'gatling': if (this.gate(name, 0.045)) { this.noiseHit(0.04, 0.13, 3400, { q: 3 }); this.tone(160, 0.03, 'square', 0.03, 80); } break;
      case 'breacher': if (this.gate(name, 0.08)) { this.noiseHit(0.22, 0.4, 1800, { verb: 0.2 }); this.tone(120, 0.12, 'sine', 0.25, 50); this.noiseHit(0.05, 0.1, 3000, { type: 'bandpass', q: 4, delay: 0.24 }); } break;
      case 'mortar': if (this.gate(name, 0.08)) { this.tone(140, 0.22, 'sine', 0.38, 55); this.noiseHit(0.14, 0.18, 900); this.tone(900, 0.5, 'sine', 0.02, 300, 0.12); } break;
      case 'shell': if (this.gate(name, 0.07)) this.boom(0.8); break;
      case 'boom': if (this.gate(name, 0.06)) this.boom(1); break;
      case 'flak': if (this.gate(name, 0.07)) { this.tone(180, 0.08, 'square', 0.08, 70); this.noiseHit(0.08, 0.2, 2200); this.tone(170, 0.08, 'square', 0.06, 70, 0.07); } break;
      case 'flakPop': if (this.gate(name, 0.06)) { this.noiseHit(0.16, 0.22, 2400, { verb: 0.3 }); this.tone(300, 0.08, 'triangle', 0.08, 120); } break;
      case 'cryo': if (this.gate(name, 0.07)) { this.tone(2200, 0.14, 'triangle', 0.06, 3200); this.noiseHit(0.18, 0.08, 6000, { type: 'highpass', sweep: 1 }); } break;
      case 'tesla': if (this.gate(name, 0.08)) { this.noiseHit(0.16, 0.16, 5000, { type: 'bandpass', q: 5, sweep: 0.5 }); this.tone(90, 0.15, 'sawtooth', 0.08, 50); this.tone(1800, 0.06, 'square', 0.03, 600, 0.03); } break;
      case 'marksman': if (this.gate(name, 0.08)) { this.noiseHit(0.12, 0.34, 4000, { verb: 0.4 }); this.tone(700, 0.12, 'sawtooth', 0.06, 150); } break;
      case 'railgun': if (this.gate(name, 0.15)) { this.tone(300, 0.3, 'sawtooth', 0.1, 2400); this.noiseHit(0.25, 0.34, 7000, { delay: 0.05, verb: 0.5 }); this.tone(60, 0.35, 'sine', 0.3, 30, 0.05); } break;
      case 'heli': if (this.gate(name, 0.05)) { this.noiseHit(0.035, 0.1, 3000, { q: 3 }); } break;
      case 'heliGun': if (this.gate(name, 0.05)) { this.noiseHit(0.03, 0.05, 5000, { type: 'highpass' }); } break;
      case 'rocketHit': if (this.gate(name, 0.08)) { this.boom(0.6); } break;
      case 'deploy': if (this.gate(name, 0.15)) { this.tone(110, 0.3, 'sawtooth', 0.06, 160); this.noiseHit(0.3, 0.1, 600, { sweep: 1 }); this.tone(660, 0.06, 'square', 0.04, undefined, 0.25); } break;
      case 'cash': if (this.gate(name, 0.1)) [1046, 1318, 1568].forEach((f, i) => this.tone(f, 0.12, 'square', 0.035, undefined, i * 0.05)); break;
      // Abilities
      case 'abBoost': if (this.gate(name, 0.2)) { this.tone(300, 0.4, 'sawtooth', 0.08, 1200); this.tone(600, 0.3, 'square', 0.04, 1800, 0.1); } break;
      case 'abBlast': if (this.gate(name, 0.2)) { this.boom(1.6); this.boom(0.9, 0.12); } break;
      case 'abSnipe': if (this.gate(name, 0.2)) { this.tone(1200, 0.25, 'sine', 0.06, 2400); this.noiseHit(0.4, 0.45, 5000, { delay: 0.25, verb: 0.8 }); this.tone(70, 0.4, 'sine', 0.35, 30, 0.25); } break;
      case 'abFreeze': if (this.gate(name, 0.2)) { this.noiseHit(0.8, 0.25, 8000, { type: 'highpass', sweep: 0.4, verb: 0.6 }); [1568, 2093, 2637].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.04, undefined, i * 0.06, undefined, 0.008, 0.6)); } break;
      case 'abOverload': if (this.gate(name, 0.2)) { this.tone(60, 0.7, 'sawtooth', 0.15, 1200); for (let i = 0; i < 4; i++) this.noiseHit(0.1, 0.25, 4500, { type: 'bandpass', q: 6, delay: 0.15 + i * 0.09 }); } break;
      case 'abRally': if (this.gate(name, 0.2)) [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.35, 'sawtooth', 0.06, undefined, i * 0.08, undefined, 0.008, 0.5)); break;
      case 'abAirdrop': if (this.gate(name, 0.2)) { this.tone(180, 0.8, 'sawtooth', 0.05, 120); this.noiseHit(0.9, 0.06, 500, { sweep: 1 }); this.play('cash'); } break;
      // v2.4 abilities
      case 'abReveal': if (this.gate(name, 0.2)) { this.tone(1400, 0.25, 'sine', 0.08, 1100); this.tone(1400, 0.25, 'sine', 0.035, 1100, 0.35); this.tone(1400, 0.25, 'sine', 0.015, 1100, 0.7); } break;
      case 'abMark': if (this.gate(name, 0.2)) [1760, 1760, 2349].forEach((f, i) => this.tone(f, 0.08, 'square', 0.04, undefined, i * 0.09)); break;
      case 'abGuard': if (this.gate(name, 0.2)) { this.noiseHit(0.25, 0.18, 3000, { type: 'bandpass', q: 8, verb: 0.5 }); this.tone(90, 0.35, 'sine', 0.2, 60); this.tone(520, 0.4, 'triangle', 0.05, 480, 0.02); } break;
      case 'abStasis': if (this.gate(name, 0.2)) [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.6, 'sine', 0.05, f * 1.5, i * 0.05, undefined, 0.02, 0.6)); break;
      case 'abBounty': if (this.gate(name, 0.2)) [1318, 1568, 2093, 1568, 2093].forEach((f, i) => this.tone(f, 0.1, 'square', 0.03, undefined, i * 0.06)); break;
      // Enemies and bosses
      case 'enemyShot': if (this.gate(name, 0.07)) this.noiseHit(0.05, 0.08, 2000, { q: 2 }); break;
      case 'rocket': if (this.gate(name, 0.12)) { this.noiseHit(0.3, 0.12, 1500); this.tone(400, 0.3, 'sawtooth', 0.03, 150); } break;
      case 'clank': if (this.gate(name, 0.06)) { this.tone(820, 0.08, 'square', 0.06, 500); this.tone(1240, 0.05, 'square', 0.03); } break;
      case 'towerDown': if (this.gate(name, 0.2)) { this.boom(1.8); this.tone(140, 0.6, 'sawtooth', 0.12, 40); } break;
      case 'emp': if (this.gate(name, 0.5)) { this.tone(60, 0.8, 'sawtooth', 0.15, 900); this.noiseHit(0.5, 0.15, 8000, { q: 6 }); } break;
      case 'warning': if (this.gate(name, 0.5)) [880, 0, 880].forEach((f, i) => f && this.tone(f, 0.14, 'square', 0.06, undefined, i * 0.18)); break;
      case 'skillWindup': if (this.gate(name, 0.3)) { this.tone(180, 1.1, 'sawtooth', 0.07, 720, 0, undefined, 0.3); this.tone(184, 1.1, 'square', 0.03, 740, 0, undefined, 0.3); } break;
      case 'interrupt': if (this.gate(name, 0.2)) { this.tone(900, 0.25, 'square', 0.07, 200); this.noiseHit(0.2, 0.15, 3000, { type: 'bandpass', q: 3 }); } break;
      case 'hiss': if (this.gate(name, 0.3)) this.noiseHit(1.2, 0.22, 3000, { type: 'highpass', sweep: 0.5, attack: 0.08, verb: 0.4 }); break;
      case 'roar': if (this.gate(name, 0.3)) { this.tone(110, 0.8, 'sawtooth', 0.18, 70, 0, undefined, 0.06, 0.5); this.tone(116, 0.8, 'sawtooth', 0.12, 72, 0, undefined, 0.06); this.noiseHit(0.8, 0.15, 700, { sweep: 0.6, attack: 0.05 }); } break;
      case 'rumble': if (this.gate(name, 0.3)) { this.noiseHit(1, 0.4, 300, { sweep: 0.5, attack: 0.05 }); this.tone(45, 1, 'sine', 0.4, 30); } break;
      case 'shieldUp': if (this.gate(name, 0.3)) { this.tone(220, 0.6, 'sine', 0.12, 880, 0, undefined, 0.05, 0.6); this.tone(330, 0.6, 'triangle', 0.06, 1320, 0.05); } break;
      case 'enrage': if (this.gate(name, 0.5)) { this.play('roar'); [220, 207, 196].forEach((f, i) => this.tone(f, 0.3, 'square', 0.06, undefined, i * 0.2)); } break;
      case 'stun': if (this.gate(name, 0.1)) this.tone(1500, 0.1, 'square', 0.03, 400); break;
      case 'summon': if (this.gate(name, 0.3)) { this.tone(300, 0.3, 'sawtooth', 0.05, 90); this.noiseHit(0.3, 0.08, 1200); } break;
      case 'hit': if (this.gate(name, 0.04)) this.tone(300, 0.04, 'square', 0.03, 200); break;
      case 'death': if (this.gate(name, 0.05)) this.tone(520, 0.14, 'triangle', 0.08, 140); break;
      case 'deathHeavy': if (this.gate(name, 0.1)) { this.boom(0.9); this.tone(300, 0.2, 'square', 0.04, 90); } break;
      case 'bossDeath': if (this.gate(name, 0.3)) { this.boom(2); this.boom(1.4, 0.25); this.tone(200, 1.2, 'sawtooth', 0.12, 40); } break;
      case 'leak': if (this.gate(name, 0.15)) { this.tone(220, 0.25, 'sawtooth', 0.12, 110); this.tone(160, 0.3, 'square', 0.06, 80, 0.05); } break;
      // UI and game flow
      case 'coin': if (this.gate(name, 0.06)) { this.tone(1320, 0.07, 'square', 0.04); this.tone(1760, 0.1, 'square', 0.04, undefined, 0.05); } break;
      case 'place': if (this.gate(name, 0.05)) { this.tone(180, 0.1, 'sine', 0.3, 80); this.tone(330, 0.08, 'triangle', 0.12, 660); this.noiseHit(0.1, 0.14, 800); } break;
      case 'upgrade': if (this.gate(name, 0.05)) [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.11, undefined, i * 0.055, undefined, 0.008, 0.4)); break;
      case 'sell': if (this.gate(name, 0.05)) [784, 523].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.1, undefined, i * 0.06)); break;
      case 'error': if (this.gate(name, 0.1)) { this.tone(140, 0.15, 'square', 0.07); this.tone(132, 0.15, 'square', 0.05); } break;
      case 'click': if (this.gate(name, 0.03)) { this.tone(1100, 0.03, 'triangle', 0.07, 700); this.noiseHit(0.015, 0.05, 6000, { type: 'highpass' }); } break;
      case 'select': if (this.gate(name, 0.05)) { this.tone(660, 0.05, 'triangle', 0.06); this.tone(990, 0.06, 'triangle', 0.05, undefined, 0.04); } break;
      case 'tick': if (this.gate(name, 0.2)) this.tone(1320, 0.05, 'square', 0.04); break;
      case 'wave': if (this.gate(name, 0.3)) { [392, 523, 659].forEach((f, i) => this.tone(f, 0.3, 'sawtooth', 0.06, undefined, i * 0.09, undefined, 0.008, 0.4)); this.noiseHit(0.4, 0.1, 2000, { type: 'bandpass', q: 1, attack: 0.2, sweep: 1 }); } break;
      case 'boss': if (this.gate(name, 0.5)) {
        // Air-raid style siren, then low brass hits.
        this.tone(440, 1.4, 'sawtooth', 0.06, 880, 0, undefined, 0.3, 0.5);
        this.tone(880, 1.0, 'sawtooth', 0.05, 440, 1.4, undefined, 0.05, 0.5);
        [110, 104, 98].forEach((f, i) => { this.tone(f, 0.5, 'sawtooth', 0.14, undefined, 2.2 + i * 0.35); this.tone(55, 0.5, 'sine', 0.3, undefined, 2.2 + i * 0.35); });
      }
      break;
      case 'waveClear': if (this.gate(name, 0.5)) [659, 784, 988, 1319].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.08, undefined, i * 0.07, undefined, 0.008, 0.5)); break;
      case 'heal': if (this.gate(name, 0.3)) this.tone(660, 0.25, 'sine', 0.04, 990); break;
      case 'victory': [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.15, undefined, i * 0.13, undefined, 0.008, 0.5)); break;
      case 'defeat': [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.5, 'sawtooth', 0.1, undefined, i * 0.25, undefined, 0.008, 0.5)); break;
    }
  }

  // ---- Music ----

  private chord(bar: number, def: TrackDef): number[] {
    const r = def.roots[bar % def.roots.length], m = def.minor[bar % def.minor.length];
    return [r, r + (m ? 3 : 4), r + 7, r + 12];
  }

  private drum(kind: 'kick' | 'snare' | 'hat', t: number, vol: number): void {
    const delay = Math.max(0, t - this.ctx!.currentTime), out = this.musicBus;
    if (kind === 'kick') { this.tone(120, 0.22, 'sine', 0.7 * vol, 40, delay, out, 0.003); }
    else if (kind === 'snare') { this.noiseHit(0.16, 0.35 * vol, 1800, { type: 'bandpass', q: 0.8, delay, out, sweep: 0.6, verb: 0.3 }); this.tone(190, 0.08, 'triangle', 0.15 * vol, 150, delay, out, 0.003); }
    else this.noiseHit(0.035, 0.12 * vol, 8000, { type: 'highpass', delay, out, sweep: 1 });
  }

  private startMusic(): void {
    this.nextNoteTime = this.ctx!.currentTime + 0.1;
    const tick = () => {
      const ctx = this.ctx!;
      // After a stall (a slow frame, or the iPad switching apps) don't play every missed note at once:
      // that started hundreds of sounds in one go and made the stall worse. Skip ahead instead.
      if (this.nextNoteTime < ctx.currentTime - 0.1) this.nextNoteTime = ctx.currentTime + 0.05;
      while (this.nextNoteTime < ctx.currentTime + 0.25) {
        const t = this.nextNoteTime;
        const s = this.step % 16, bar = Math.floor(this.step / 16);
        if (s === 0 && this.pending !== null) { this.track = this.pending; this.pending = null; }
        const def = this.track === 'off' ? null : TRACKS[this.track];
        const stepLen = def ? 60 / def.bpm / 4 : 0.125;
        if (def && settings.music > 0 && ctx.state === 'running') {
          const delay = Math.max(0, t - ctx.currentTime), out = this.musicBus;
          const calm = this.track === 'battle' ? 0.35 + 0.65 * this.intensity : 1;
          const ch = this.chord(bar, def);
          if (def.kick[s]) this.drum('kick', t, calm);
          if (def.snare[s] && calm > 0.5) this.drum('snare', t, calm);
          if (def.hat[s] && (calm > 0.5 || s % 4 === 2)) this.drum('hat', t, calm);
          if (def.bass[s] >= 0) this.tone(hz(ch[0] - 12 + def.bass[s]), stepLen * 1.8, 'sawtooth', 0.12, undefined, delay, out, 0.01);
          if (def.arp[s] >= 0 && def.lead > 0) this.tone(hz(ch[def.arp[s]] + 12), stepLen * 1.4, 'square', 0.035 * def.lead * (0.6 + 0.4 * calm), undefined, delay, out, 0.005, 0.5);
          if (s === 0 && def.pad > 0) for (const n of ch.slice(0, 3)) {
            this.tone(hz(n), stepLen * 16, 'triangle', 0.05 * def.pad, undefined, delay, out, 0.4, 0.6);
            this.tone(hz(n) * 1.004, stepLen * 16, 'triangle', 0.03 * def.pad, undefined, delay, out, 0.4);
          }
        }
        this.nextNoteTime += stepLen;
        this.step++;
      }
    };
    this.musicTimer = window.setInterval(tick, 60);
  }

  dispose(): void { window.clearInterval(this.musicTimer); }
}

export type SfxName =
  | 'rifle' | 'gatling' | 'breacher' | 'mortar' | 'shell' | 'boom' | 'flak' | 'flakPop' | 'cryo' | 'tesla' | 'marksman' | 'railgun'
  | 'heli' | 'heliGun' | 'rocketHit' | 'deploy' | 'cash'
  | 'abBoost' | 'abBlast' | 'abSnipe' | 'abFreeze' | 'abOverload' | 'abRally' | 'abAirdrop'
  | 'abReveal' | 'abMark' | 'abGuard' | 'abStasis' | 'abBounty'
  | 'enemyShot' | 'rocket' | 'clank' | 'towerDown' | 'emp' | 'warning' | 'skillWindup' | 'interrupt' | 'hiss' | 'roar' | 'rumble' | 'shieldUp' | 'enrage'
  | 'stun' | 'summon' | 'hit' | 'death' | 'deathHeavy' | 'bossDeath' | 'leak'
  | 'coin' | 'place' | 'upgrade' | 'sell' | 'error' | 'click' | 'select' | 'tick' | 'wave' | 'boss' | 'waveClear' | 'heal' | 'victory' | 'defeat';

export const sfx = new SoundEngine();

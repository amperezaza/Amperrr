import { settings } from '../core/storage';

type Wave = OscillatorType;

/**
 * All sound is synthesised with Web Audio, so the game ships with no audio files.
 * The context is created lazily on the first user gesture (browser autoplay rules).
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxGain!: GainNode;
  private musicGain!: GainNode;
  private noise!: AudioBuffer;
  private lastPlay = new Map<string, number>();
  private musicTimer = 0;
  private musicStep = 0;
  private nextNoteTime = 0;

  unlock(): void {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const comp = this.ctx.createDynamicsCompressor();
    comp.connect(this.ctx.destination);
    this.sfxGain = this.ctx.createGain();
    this.musicGain = this.ctx.createGain();
    this.sfxGain.connect(comp);
    this.musicGain.connect(comp);
    const len = this.ctx.sampleRate * 0.5;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    this.startMusic();
  }

  applyVolumes(): void {
    if (!this.ctx) return;
    this.sfxGain.gain.value = settings.sfx * 0.5;
    this.musicGain.gain.value = settings.music * 0.22;
  }

  /** Limits how often a sound can retrigger so dense fights don't clip. */
  private gate(key: string, minGap: number): boolean {
    if (!this.ctx) return false;
    const now = this.ctx.currentTime;
    if ((this.lastPlay.get(key) ?? -1) + minGap > now) return false;
    this.lastPlay.set(key, now);
    return settings.sfx > 0;
  }

  private tone(freq: number, dur: number, type: Wave, vol: number, slideTo?: number, delay = 0, out?: AudioNode): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out ?? this.sfxGain);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private burst(dur: number, vol: number, freq: number, q = 1, delay = 0): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.2), t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.sfxGain);
    s.start(t);
    s.stop(t + dur + 0.02);
  }

  play(name: SfxName): void {
    if (!this.ctx) return;
    switch (name) {
      case 'rifle': if (this.gate(name, 0.06)) { this.burst(0.06, 0.18, 2600, 2); this.tone(220, 0.05, 'square', 0.04, 90); } break;
      case 'gatling': if (this.gate(name, 0.045)) this.burst(0.04, 0.12, 3200, 3); break;
      case 'breacher': if (this.gate(name, 0.08)) { this.burst(0.18, 0.35, 1800, 1); this.tone(120, 0.12, 'sine', 0.2, 50); } break;
      case 'mortar': if (this.gate(name, 0.08)) { this.tone(160, 0.18, 'sine', 0.3, 60); this.burst(0.12, 0.15, 1200); } break;
      case 'boom': if (this.gate(name, 0.06)) this.burst(0.35, 0.35, 900); break;
      case 'cryo': if (this.gate(name, 0.07)) this.tone(2200, 0.12, 'triangle', 0.06, 3000); break;
      case 'tesla': if (this.gate(name, 0.08)) { this.burst(0.15, 0.14, 5000, 4); this.tone(90, 0.15, 'sawtooth', 0.06, 50); } break;
      case 'marksman': if (this.gate(name, 0.08)) { this.burst(0.1, 0.3, 4000, 1); this.tone(700, 0.12, 'sawtooth', 0.06, 150); } break;
      case 'railgun': if (this.gate(name, 0.15)) { this.tone(300, 0.35, 'sawtooth', 0.12, 2400); this.burst(0.2, 0.3, 6000, 2, 0.05); } break;
      case 'enemyShot': if (this.gate(name, 0.07)) this.burst(0.05, 0.08, 2000, 2); break;
      case 'rocket': if (this.gate(name, 0.12)) { this.burst(0.3, 0.12, 1500, 1); this.tone(400, 0.3, 'sawtooth', 0.03, 150); } break;
      case 'clank': if (this.gate(name, 0.06)) { this.tone(820, 0.08, 'square', 0.06, 500); this.tone(1240, 0.05, 'square', 0.03); } break;
      case 'towerDown': if (this.gate(name, 0.2)) { this.burst(0.8, 0.5, 1200); this.tone(140, 0.6, 'sawtooth', 0.15, 40); } break;
      case 'emp': if (this.gate(name, 0.5)) { this.tone(60, 0.8, 'sawtooth', 0.15, 900); this.burst(0.5, 0.15, 8000, 6); } break;
      case 'warning': if (this.gate(name, 0.5)) [880, 0, 880].forEach((f, i) => f && this.tone(f, 0.14, 'square', 0.06, undefined, i * 0.18)); break;
      case 'hit': if (this.gate(name, 0.04)) this.tone(300, 0.04, 'square', 0.03, 200); break;
      case 'death': if (this.gate(name, 0.05)) this.tone(520, 0.14, 'triangle', 0.08, 140); break;
      case 'bossDeath': if (this.gate(name, 0.3)) { this.burst(1, 0.45, 1500); this.tone(200, 0.9, 'sawtooth', 0.15, 40); } break;
      case 'leak': if (this.gate(name, 0.15)) { this.tone(220, 0.25, 'sawtooth', 0.12, 110); this.tone(160, 0.3, 'square', 0.06, 80, 0.05); } break;
      case 'coin': if (this.gate(name, 0.06)) { this.tone(1320, 0.07, 'square', 0.04); this.tone(1760, 0.1, 'square', 0.04, undefined, 0.05); } break;
      case 'place': if (this.gate(name, 0.05)) { this.tone(330, 0.08, 'triangle', 0.15, 660); this.burst(0.08, 0.1, 800); } break;
      case 'upgrade': if (this.gate(name, 0.05)) [523, 659, 784].forEach((f, i) => this.tone(f, 0.15, 'triangle', 0.12, undefined, i * 0.06)); break;
      case 'sell': if (this.gate(name, 0.05)) [784, 523].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.1, undefined, i * 0.06)); break;
      case 'error': if (this.gate(name, 0.1)) this.tone(140, 0.15, 'square', 0.08); break;
      case 'click': if (this.gate(name, 0.03)) this.tone(880, 0.04, 'triangle', 0.08); break;
      case 'wave': if (this.gate(name, 0.3)) [392, 523, 659].forEach((f, i) => this.tone(f, 0.3, 'sawtooth', 0.06, undefined, i * 0.09)); break;
      case 'boss': if (this.gate(name, 0.5)) [110, 104, 98].forEach((f, i) => this.tone(f, 0.5, 'sawtooth', 0.12, undefined, i * 0.35)); break;
      case 'heal': if (this.gate(name, 0.3)) this.tone(660, 0.25, 'sine', 0.04, 990); break;
      case 'victory': [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.15, undefined, i * 0.13)); break;
      case 'defeat': [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.45, 'sawtooth', 0.1, undefined, i * 0.22)); break;
    }
  }

  /** Gentle generative pentatonic loop, scheduled with a lookahead timer. */
  private startMusic(): void {
    const scale = [220, 247, 262, 294, 330, 349, 392, 440];
    const pattern = [0, 2, 4, 2, 5, 4, 2, 1, 0, 3, 5, 3, 6, 5, 3, 2];
    const bass = [110, 110, 87, 98];
    this.nextNoteTime = this.ctx!.currentTime + 0.1;
    const tick = () => {
      const ctx = this.ctx!;
      while (this.nextNoteTime < ctx.currentTime + 0.3) {
        const step = this.musicStep++;
        const delay = Math.max(0, this.nextNoteTime - ctx.currentTime);
        if (settings.music > 0 && ctx.state === 'running') {
          this.tone(scale[pattern[step % 16]], 0.5, 'triangle', 0.12, undefined, delay, this.musicGain);
          if (step % 8 === 0) this.tone(bass[(step / 8) % 4], 2.2, 'sine', 0.25, undefined, delay, this.musicGain);
          if (step % 4 === 0) this.tone(70, 0.18, 'sine', 0.5, 40, delay, this.musicGain);
        }
        this.nextNoteTime += 0.32;
      }
    };
    this.musicTimer = window.setInterval(tick, 100);
  }

  dispose(): void { window.clearInterval(this.musicTimer); }
}

export type SfxName =
  | 'rifle' | 'gatling' | 'breacher' | 'mortar' | 'boom' | 'cryo' | 'tesla' | 'marksman' | 'railgun'
  | 'enemyShot' | 'rocket' | 'clank' | 'towerDown' | 'emp' | 'warning' | 'hit' | 'death' | 'bossDeath' | 'leak' | 'coin'
  | 'place' | 'upgrade' | 'sell' | 'error' | 'click' | 'wave' | 'boss' | 'heal' | 'victory' | 'defeat';

export const sfx = new SoundEngine();

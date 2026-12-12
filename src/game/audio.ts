import type { AudioSettings } from './types';

/**
 * Procedural Web Audio synthesizer for Han dynasty pentatonic ambience and combat/world SFX.
 * Respects all three user volume sliders: bgmVolume, creatureVolume, dialogueVolume.
 */
export class HanAudioEngine {
  private ctx: AudioContext | null = null;
  private settings: AudioSettings = {
    bgmVolume: 0.45,
    creatureVolume: 0.7,
    dialogueVolume: 0.85,
  };
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private running = false;

  // Traditional Chinese pentatonic scale (宮商角徵羽) in Hz
  private readonly scale = [220, 246.94, 293.66, 329.63, 392.0, 440, 493.88, 587.33];

  public updateSettings(next: AudioSettings): void {
    this.settings = { ...next };
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public startBgm(): void {
    if (this.running) return;
    this.running = true;
    const playNote = () => {
      if (!this.running) return;
      if (this.settings.bgmVolume > 0.01 && this.ctx && this.ctx.state === 'running') {
        const pattern = [0, 2, 3, 5, 3, 2, 4, 2, 0, 1, 2, 4, 5, 4, 3, 2];
        const freq = this.scale[pattern[this.bgmStep % pattern.length]];
        this.bgmStep++;
        this.pluckGuzheng(freq, 0.08 * this.settings.bgmVolume, 1.4);
        if (this.bgmStep % 4 === 0) {
          this.pluckGuzheng(freq * 0.5, 0.06 * this.settings.bgmVolume, 2.2);
        }
      }
      this.bgmTimer = window.setTimeout(playNote, 920);
    };
    this.bgmTimer = window.setTimeout(playNote, 600);
  }

  public stopBgm(): void {
    this.running = false;
    if (this.bgmTimer !== null) {
      window.clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  public unlock(): void {
    this.ensureContext();
    this.startBgm();
  }

  private pluckGuzheng(freq: number, volume: number, duration: number): void {
    const ctx = this.ctx;
    if (!ctx || volume <= 0.001) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = 'triangle';
    osc2.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 2, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 4, now);
    filter.frequency.exponentialRampToValueAtTime(freq * 1.2, now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + duration + 0.05);
    osc2.stop(now + duration + 0.05);
  }

  public playSwordSwing(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.settings.creatureVolume <= 0.01) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(360 * (0.94 + Math.random() * 0.12), now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.14);
    gain.gain.setValueAtTime(0.11 * this.settings.creatureVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playBowRelease(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.settings.creatureVolume <= 0.01) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.09);
    gain.gain.setValueAtTime(0.14 * this.settings.creatureVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playHitImpact(heavy = false): void {
    const ctx = this.ensureContext();
    if (!ctx || this.settings.creatureVolume <= 0.01) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(heavy ? 140 : 220, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + (heavy ? 0.18 : 0.1));
    gain.gain.setValueAtTime((heavy ? 0.16 : 0.1) * this.settings.creatureVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.2 : 0.12));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playSkillCast(pitch = 440): void {
    const ctx = this.ensureContext();
    if (!ctx || this.settings.creatureVolume <= 0.01) return;
    this.pluckGuzheng(pitch, 0.16 * this.settings.creatureVolume, 0.55);
    this.pluckGuzheng(pitch * 1.5, 0.1 * this.settings.creatureVolume, 0.45);
  }

  public playDialogueChime(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.settings.dialogueVolume <= 0.01) return;
    this.pluckGuzheng(587.33, 0.12 * this.settings.dialogueVolume, 0.35);
  }

  public playPickup(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.settings.dialogueVolume <= 0.01) return;
    this.pluckGuzheng(659.25, 0.11 * this.settings.dialogueVolume, 0.25);
  }

  public dispose(): void {
    this.stopBgm();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

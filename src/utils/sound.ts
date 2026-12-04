class SoundEffects {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private tone(freq: number, duration: number, type: OscillatorType = 'sine', volume = 0.07): void {
    if (!this.enabled || typeof window === 'undefined') return;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
      gain.gain.setValueAtTime(volume, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + duration);
    } catch {
      // Ignore browser autoplay restrictions
    }
  }

  public playCard(): void {
    this.tone(520, 0.08, 'triangle', 0.08);
  }

  public drawCard(): void {
    this.tone(330, 0.08, 'sine', 0.06);
  }

  public shoutUno(): void {
    this.tone(660, 0.11, 'triangle', 0.09);
    setTimeout(() => this.tone(880, 0.16, 'triangle', 0.09), 90);
  }

  public roundOver(didWin: boolean): void {
    if (didWin) {
      this.tone(523.25, 0.13, 'triangle', 0.09);
      setTimeout(() => this.tone(659.25, 0.13, 'triangle', 0.09), 110);
      setTimeout(() => this.tone(783.99, 0.24, 'triangle', 0.1), 220);
    } else {
      this.tone(392, 0.15, 'sine', 0.07);
      setTimeout(() => this.tone(329.63, 0.22, 'sine', 0.07), 130);
    }
  }
}

export const soundFx = new SoundEffects();

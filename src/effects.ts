/** The sounds of a run, made on the spot, so there is nothing to load. */
export type Effect = "step" | "jump" | "land" | "slide" | "grab" | "fall" | "miss" | "bump" | "combo" | "finish";

/** Quick typing would turn the steps into a drum roll. */
const STEP_GAP = 0.09;

export class Effects {
  private out: GainNode;
  private hiss: AudioBuffer;
  private stepped = -Infinity;

  constructor(private context: AudioContext) {
    this.out = context.createGain();
    this.out.gain.value = 0.5;
    this.out.connect(context.destination);
    this.hiss = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = this.hiss.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }

  play(effect: Effect): void {
    const now = this.context.currentTime;
    switch (effect) {
      case "step": {
        if (now - this.stepped < STEP_GAP) return;
        this.stepped = now;
        const pitch = 0.85 + Math.random() * 0.3; // no two steps are the same
        return this.noise("lowpass", 1500 * pitch, 400 * pitch, 0.09, 1);
      }
      case "jump":
        return this.noise("bandpass", 700, 2200, 0.28, 1.2);
      case "land":
        this.noise("lowpass", 900, 180, 0.14, 0.6);
        return this.tone("sine", 130, 55, 0.14, 0.5);
      case "slide":
        return this.noise("bandpass", 2200, 900, 0.5, 1);
      case "grab":
        this.noise("lowpass", 1600, 400, 0.1, 0.9);
        return this.tone("sine", 180, 110, 0.08, 0.3);
      case "fall":
        this.tone("triangle", 620, 110, 0.55, 0.4);
        this.noise("lowpass", 600, 120, 0.25, 0.8, 0.55);
        return;
      case "miss":
        return this.tone("square", 170, 120, 0.2, 0.3);
      case "bump":
        this.tone("triangle", 380, 260, 0.12, 0.4);
        return this.tone("square", 170, 110, 0.18, 0.12, 0.03);
      case "combo":
        this.tone("triangle", 659, 659, 0.12, 0.35);
        return this.tone("triangle", 988, 988, 0.25, 0.35, 0.08);
      case "finish":
        return [523, 659, 784, 1047].forEach((pitch, i) => this.tone("triangle", pitch, pitch, i === 3 ? 0.5 : 0.16, 0.35, i * 0.1));
    }
  }

  private noise(type: BiquadFilterType, from: number, to: number, seconds: number, volume: number, delay = 0): void {
    const start = this.context.currentTime + delay;
    const source = this.context.createBufferSource();
    source.buffer = this.hiss;
    const filter = this.context.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + seconds);
    source.connect(filter).connect(this.fade(start, seconds, volume));
    source.start(start, Math.random() * (1 - seconds));
    source.stop(start + seconds);
  }

  private tone(type: OscillatorType, from: number, to: number, seconds: number, volume: number, delay = 0): void {
    const start = this.context.currentTime + delay;
    const source = this.context.createOscillator();
    source.type = type;
    source.frequency.setValueAtTime(from, start);
    source.frequency.exponentialRampToValueAtTime(to, start + seconds);
    source.connect(this.fade(start, seconds, volume));
    source.start(start);
    source.stop(start + seconds);
  }

  /** In at once, but not with a click, and then away. */
  private fade(start: number, seconds: number, volume: number): GainNode {
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    gain.connect(this.out);
    return gain;
  }
}

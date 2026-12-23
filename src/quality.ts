export interface Tier {
  /** Most pixels rendered per frame, whatever the window size. */
  pixels: number;
  /** Multisampling. */
  samples: number;
  shadow: number;
}

export const TIERS: readonly Tier[] = [
  { pixels: 2.6e6, samples: 4, shadow: 2048 },
  { pixels: 2.1e6, samples: 2, shadow: 2048 },
  { pixels: 1.45e6, samples: 4, shadow: 2048 },
  { pixels: 0.95e6, samples: 4, shadow: 1024 },
  { pixels: 0.6e6, samples: 2, shadow: 1024 },
];

/** Milliseconds a heavy frame may take when choosing the starting tier. Leaves headroom inside 16.7. */
const TARGET = 14;
const SLOW_FRAME = 0.0215;
const WINDOW = 0.75;

/** Picks a tier by timing real frames, then steps down if playback runs long. It never steps back up, so it cannot flicker. */
export class Quality {
  private index = 0;
  private sum = 0;
  private frames = 0;
  private slowWindows = 0;
  private readonly onChange: (tier: Tier) => void;

  constructor(onChange: (tier: Tier) => void) {
    this.onChange = onChange;
  }

  /** Tries each tier from the top until a frame is fast enough. `measure` returns milliseconds per frame. */
  calibrate(measure: () => number): void {
    while (this.index < TIERS.length - 1 && measure() > TARGET) {
      this.index++;
      this.onChange(this.tier);
    }
  }

  get tier(): Tier {
    return TIERS[this.index];
  }

  sample(dt: number): void {
    // A gap this long is a hidden tab or a stall, not rendering cost.
    if (this.index === TIERS.length - 1 || dt > 0.25) return;
    this.sum += dt;
    this.frames++;
    if (this.sum < WINDOW) return;
    this.slowWindows = this.sum / this.frames > SLOW_FRAME ? this.slowWindows + 1 : 0;
    this.sum = this.frames = 0;
    if (this.slowWindows < 2) return;
    this.slowWindows = 0;
    this.index++;
    this.onChange(this.tier);
  }
}

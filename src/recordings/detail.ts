// The waveform in detail. The overview is too coarse to zoom into, so the first zoom fetches every hundredth of a
// second. For hours of sound that takes a while, so the part on screen comes first.
import { api } from "../api";
import { covers, type Loudness, type Range } from "./zoom";

const LONGEST = 120; // seconds; up to here a part comes right away, and further out the overview will do

export class Detail {
  private whole: Loudness | null = null;
  private part: Loudness | null = null;
  private loadingWhole = false;
  private loadingPart = false;

  constructor(
    private readonly path: string,
    private readonly loaded: () => void,
  ) {}

  /** The finest there is for a window, null if only the overview has it. */
  for(range: Range) {
    if (this.whole) return this.whole;
    return this.part && covers(this.part, range) ? this.part : null;
  }

  /** Fetches what a window needs, once. */
  want(range: Range) {
    if (this.for(range)) return;
    if (!this.loadingWhole) this.loadWhole();
    if (!this.loadingPart && range[1] - range[0] <= LONGEST) this.loadPart(range);
  }

  private async loadWhole() {
    this.loadingWhole = true;
    try {
      this.whole = await this.fetch(); // without ffmpeg there is nothing, and asking again would not help
      this.loaded();
    } catch (e) {
      this.loadingWhole = false;
      console.warn("No fine waveform for this recording", e);
    }
  }

  /** With as much again on both sides, so that moving has something to show. */
  private async loadPart([from, to]: Range) {
    this.loadingPart = true;
    const size = to - from;
    const start = Math.max(0, from - size);
    try {
      this.part = await this.fetch({ from: start, length: to + size - start });
      if (this.part) this.loaded();
    } catch (e) {
      console.warn("No fine waveform for this part", e);
    } finally {
      this.loadingPart = false;
    }
  }

  private async fetch(part?: { from: number; length: number }): Promise<Loudness | null> {
    const { levels, top, seconds } = await api.finePeaks(this.path, part);
    if (!levels) return null;
    return { values: Float32Array.from(atob(levels), (c) => (c.charCodeAt(0) / 255) * top), seconds, start: part?.from ?? 0 };
  }
}

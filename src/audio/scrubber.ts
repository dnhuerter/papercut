// Scrubbing: while an edge is dragged, the sound right at the edge repeats.
import { playbackGain } from "./loudness";
import { audioContext, claimOutput, hasOutput, type Sound } from "./output";
import { recordingDuration } from "./recordings";
import { type AudioWindow, loadWindow } from "./window";

const REPEAT = 180; // milliseconds
const MIN_PAUSE = 65; // milliseconds between two snippets while the mouse moves
const AROUND = 3; // seconds loaded on both sides
const FADE = 0.006;
const CUT_OFF = 0.008;

export class Scrubber implements Sound {
  private readonly context = audioContext();
  private readonly timer = setInterval(() => this.tick(), REPEAT);
  private snippet: { start: number; end: number } | null = null;
  private audio: AudioWindow | null = null;
  private loading = false;
  private lastTick = Number.NEGATIVE_INFINITY;
  private playing: { node: AudioBufferSourceNode; gain: GainNode } | null = null;

  constructor(
    private readonly path: string,
    private readonly onError: (e: unknown) => void,
  ) {
    claimOutput(this);
    this.context.resume().catch((e) => this.fail(e));
  }

  /** Repeats this part of the recording from now on. */
  update(start: number, end: number) {
    this.snippet = { start, end };
    this.tick();
  }

  stop() {
    clearInterval(this.timer);
    this.silence();
  }

  private fail(e: unknown) {
    if (!hasOutput(this)) return;
    this.stop();
    this.onError(e);
  }

  private tick() {
    if (!hasOutput(this) || !this.snippet || this.context.state !== "running") return;
    const { start, end } = this.snippet;
    if (!this.audio || start < this.audio.offset || end > this.audio.offset + this.audio.buffer.duration + 0.0001) return void this.load(start, end);
    const now = performance.now();
    if (now - this.lastTick < MIN_PAUSE) return;
    this.lastTick = now;
    this.silence();
    this.sound(this.audio, start, end);
  }

  private async load(start: number, end: number) {
    if (this.loading) return;
    this.loading = true;
    try {
      this.audio = await loadWindow(this.path, Math.max(0, start - AROUND), Math.min(recordingDuration(this.path) || end + AROUND, end + AROUND));
    } catch (e) {
      this.fail(e);
    } finally {
      this.loading = false;
    }
  }

  private sound({ buffer, offset }: AudioWindow, start: number, end: number) {
    const now = this.context.currentTime;
    const length = Math.min(end - start, buffer.duration - (start - offset));
    if (length <= 0) return;
    const node = this.context.createBufferSource();
    const gain = this.context.createGain();
    node.buffer = buffer;
    node.connect(gain).connect(this.context.destination);
    const level = playbackGain(buffer, start - offset, length);
    const fade = Math.min(FADE, length / 4);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(level, now + fade);
    gain.gain.setValueAtTime(level, now + length - fade);
    gain.gain.linearRampToValueAtTime(0, now + length);
    node.onended = () => gain.disconnect();
    node.start(now, start - offset, length);
    this.playing = { node, gain };
  }

  /** Fades the current snippet out quickly, so it does not click. */
  private silence() {
    if (!this.playing) return;
    const { node, gain } = this.playing;
    const now = this.context.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + CUT_OFF);
    node.stop(now + CUT_OFF + 0.001);
    this.playing = null;
  }
}

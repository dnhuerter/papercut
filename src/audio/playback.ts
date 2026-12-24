// Plays passages of recordings without gaps, and reports where it is.
import { audioContext, claimOutput, hasOutput, type Sound, stopSound } from "./output";
import { loadWindow } from "./window";

export interface PlayItem {
  source: string;
  parts: { start: number; end: number }[];
}
interface Callbacks {
  onProgress?: (sourceTime: number) => void; // seconds in the recording
  onStop?: () => void; // always called once, also at the end and after an error
  onError: (e: unknown) => void;
}
interface Piece {
  start: number;
  end: number;
}

const PIECE = 30; // seconds decoded at a time
const AHEAD = 20; // seconds scheduled in advance
const LEAD_IN = 0.08;

class Playback implements Sound {
  private readonly context = audioContext();
  private readonly nodes = new Set<AudioBufferSourceNode>();
  private readonly spans: { from: number; to: number; sourceStart: number }[] = [];
  private startedAt = 0;
  private scheduled = 0; // seconds since startedAt that are filled with audio
  private complete = false;
  private frame = 0;

  constructor(
    private readonly item: PlayItem,
    private readonly callbacks: Callbacks,
  ) {}

  async run() {
    try {
      await this.context.resume();
      for (const piece of pieces(this.item)) {
        await this.untilNeeded();
        const { buffer, offset } = await loadWindow(this.item.source, piece.start, piece.end);
        if (!hasOutput(this)) return;
        this.schedule(piece, buffer, offset);
      }
      this.complete = true;
      if (!this.spans.length) stopSound();
    } catch (e) {
      if (!hasOutput(this)) return;
      stopSound();
      this.callbacks.onError(e);
    }
  }

  stop() {
    cancelAnimationFrame(this.frame);
    for (const node of this.nodes) node.stop();
    this.nodes.clear();
    this.callbacks.onStop?.();
  }

  private get time() {
    return Math.max(0, this.context.currentTime - this.startedAt);
  }

  private async untilNeeded() {
    while (hasOutput(this) && this.startedAt && this.scheduled - this.time > AHEAD) await new Promise((r) => setTimeout(r, 500));
  }

  private schedule(piece: Piece, buffer: AudioBuffer, offset: number) {
    const first = !this.startedAt;
    if (first) this.startedAt = this.context.currentTime + LEAD_IN;
    const node = this.context.createBufferSource();
    node.buffer = buffer;
    node.connect(this.context.destination);
    node.onended = () => this.nodes.delete(node);
    this.nodes.add(node);
    const length = piece.end - piece.start;
    const at = Math.max(this.startedAt + this.scheduled, this.context.currentTime + 0.02); // later, if loading took too long
    node.start(at, piece.start - offset, length);
    const from = at - this.startedAt;
    this.scheduled = from + length;
    this.spans.push({ from, to: this.scheduled, sourceStart: piece.start });
    if (first) this.report();
  }

  /** Runs with every picture until everything has been played. */
  private readonly report = () => {
    const { time } = this;
    const span = this.spans.find((s) => time >= s.from && time < s.to);
    if (span) this.callbacks.onProgress?.(span.sourceStart + time - span.from);
    if (this.complete && time >= this.scheduled) return stopSound();
    this.frame = requestAnimationFrame(this.report);
  };
}

function pieces({ parts }: PlayItem): Piece[] {
  const found: Piece[] = [];
  for (const { start, end } of parts) {
    for (let at = start; at < end; at += PIECE) found.push({ start: at, end: Math.min(end, at + PIECE) });
  }
  return found;
}

let current: Playback | null = null;

export function playParts(item: PlayItem, callbacks: Callbacks) {
  const playback = new Playback(item, callbacks);
  claimOutput(playback);
  current = playback;
  void playback.run();
}

export const isPlaying = () => !!current && hasOutput(current);

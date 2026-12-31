// Plays passages of recordings without gaps, and spoken lines between them, and reports where it is.
import { playbackGain } from "./loudness";
import { audioContext, claimOutput, hasOutput, type Sound, stopSound } from "./output";
import { type AudioWindow, loadWindow } from "./window";

export interface PlayItem {
  source: string;
  parts: { start: number; end: number }[];
}
/** A sound that is made while the ones before it play. */
export interface SpokenItem {
  speak: () => Promise<AudioWindow>;
}
interface Callbacks {
  onProgress?: (sourceTime: number, item: number) => void; // seconds in the recording, and which of the items
  onStop?: () => void; // always called once, also at the end and after an error
  onError: (e: unknown) => void;
}
interface Piece {
  item: number;
  start: number;
  end: number; // Infinity: to the end of the sound
  gap: number; // silence before it
  load: () => Promise<AudioWindow>;
}

const PIECE = 30; // seconds decoded at a time
const AHEAD = 20; // seconds scheduled in advance
const LEAD_IN = 0.08;
const GAP = 0.4; // seconds between two items

class Playback implements Sound {
  private readonly context = audioContext();
  private readonly nodes = new Set<AudioBufferSourceNode>();
  private readonly spans: { from: number; to: number; sourceStart: number; item: number }[] = [];
  private startedAt = 0;
  private scheduled = 0; // seconds since startedAt that are filled with audio
  private complete = false;
  private failed: unknown = null;
  private frame = 0;

  constructor(
    private readonly items: (PlayItem | SpokenItem)[],
    private readonly callbacks: Callbacks,
  ) {}

  async run() {
    try {
      await this.context.resume();
      for (const piece of this.items.flatMap(pieces)) {
        await this.untilNeeded();
        const { buffer, offset } = await piece.load();
        if (!hasOutput(this)) return;
        this.schedule(piece, buffer, offset);
      }
      this.complete = true;
      this.finishIfPlayed();
    } catch (e) {
      if (!hasOutput(this)) return;
      this.failed = e;
      this.complete = true;
      this.finishIfPlayed(); // otherwise what is ready plays to its end first
    }
  }

  stop() {
    cancelAnimationFrame(this.frame);
    for (const node of this.nodes) node.stop();
    this.nodes.clear();
    this.callbacks.onStop?.();
  }

  /** Also when nobody sees the page: it draws no pictures then, and report() stands still. */
  private finishIfPlayed() {
    if (this.complete && !this.nodes.size && hasOutput(this)) this.finish();
  }

  private finish() {
    stopSound();
    if (this.failed) this.callbacks.onError(this.failed);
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
    const gain = this.context.createGain();
    gain.gain.value = playbackGain(buffer, piece.start - offset, piece.end === Infinity ? buffer.duration : piece.end - piece.start);
    node.connect(gain).connect(this.context.destination);
    node.onended = () => {
      this.nodes.delete(node);
      this.finishIfPlayed();
    };
    this.nodes.add(node);
    const length = (piece.end === Infinity ? offset + buffer.duration : piece.end) - piece.start;
    const at = Math.max(this.startedAt + this.scheduled + (first ? 0 : piece.gap), this.context.currentTime + 0.02); // later, if loading took too long
    node.start(at, piece.start - offset, length);
    const from = at - this.startedAt;
    this.scheduled = from + length;
    this.spans.push({ from, to: this.scheduled, sourceStart: piece.start, item: piece.item });
    if (first) this.report();
  }

  /** Runs with every picture until everything has been played. */
  private readonly report = () => {
    const { time } = this;
    const span = this.spans.find((s) => time >= s.from && time < s.to);
    if (span) this.callbacks.onProgress?.(span.sourceStart + time - span.from, span.item);
    if (this.complete && time >= this.scheduled) return this.finish();
    this.frame = requestAnimationFrame(this.report);
  };
}

function pieces(item: PlayItem | SpokenItem, index: number): Piece[] {
  if ("speak" in item) return [{ item: index, start: 0, end: Infinity, gap: GAP, load: item.speak }];
  const found: Piece[] = [];
  for (const part of item.parts) {
    for (let start = part.start; start < part.end; start += PIECE) {
      const end = Math.min(part.end, start + PIECE);
      found.push({ item: index, start, end, gap: found.length ? 0 : GAP, load: () => loadWindow(item.source, start, end) });
    }
  }
  return found;
}

let current: Playback | null = null;

export const playParts = (item: PlayItem, callbacks: Callbacks) => playAll([item], callbacks);

/** One after another, with a breath between them. */
export function playAll(items: (PlayItem | SpokenItem)[], callbacks: Callbacks) {
  const playback = new Playback(items, callbacks);
  current = playback; // first, because claiming the output asks what plays
  claimOutput(playback);
  void playback.run();
}

export const isPlaying = () => !!current && hasOutput(current);

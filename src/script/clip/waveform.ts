// The waveform in the cut panel: six seconds around the edge that is being moved.
import { api } from "../../api";
import { recordingDuration } from "../../audio/recordings";
import { type AudioWindow, loadWindow } from "../../audio/window";
import { cssVar } from "../../util";
import { type ClipAttrs, type Edge, edgeTime, parts } from "./model";

const AROUND = 3; // seconds on both sides of the edge
const EDGE_WIDTH = 4;

/** A recording whose length is not known yet can at least be opened a bit further. */
export const lengthOf = (clip: ClipAttrs) => recordingDuration(clip.source) || clip.end + 30;

/** The seconds the waveform shows for an edge. */
export function visibleRange(clip: ClipAttrs, edge: Edge) {
  if (edge.cut !== null) {
    const left = edgeTime(clip, { ...edge, side: "end" });
    const right = edgeTime(clip, { ...edge, side: "start" });
    const context = Math.min(AROUND, Math.max(0.35, right - left));
    return { from: Math.max(0, left - context), to: Math.min(lengthOf(clip), right + context) };
  }
  const time = edgeTime(clip, edge);
  return { from: Math.max(0, time - AROUND), to: Math.min(lengthOf(clip), time + AROUND) };
}

export class Waveform {
  fixed: { from: number; to: number } | null = null;
  private audio: AudioWindow | null = null;
  private loading = false;
  private overview?: { peaks: number[]; duration: number };

  constructor(private readonly canvas: HTMLCanvasElement) {}

  /** Loads what is missing. Does nothing when the visible part is already there. */
  async load(clip: ClipAttrs, edge: Edge) {
    const { from, to } = this.fixed ?? visibleRange(clip, edge);
    if (this.loading || this.covers(from, to)) return;
    this.loading = true;
    try {
      if (to - from > 60) this.overview ??= await api.peaks(clip.source);
      else this.audio = await loadWindow(clip.source, from, to);
    } finally {
      this.loading = false;
    }
  }

  private covers(from: number, to: number) {
    if (!this.audio) return false;
    const { offset, buffer } = this.audio;
    return from >= offset && to <= offset + buffer.duration + 0.1;
  }

  draw(clip: ClipAttrs, edge: Edge) {
    const { width, height } = this.canvas;
    const context = this.canvas.getContext("2d")!;
    const { from, to } = this.fixed ?? visibleRange(clip, edge);
    const x = (time: number) => ((time - from) / (to - from)) * width;
    context.clearRect(0, 0, width, height);
    context.fillStyle = cssVar("--wave");
    this.peaks(from, to, width).forEach((peak, i) => context.fillRect(i, (height - peak * height) / 2, 1, Math.max(1, peak * height)));
    context.fillStyle = cssVar("--accent-soft");
    if (edge.cut !== null) {
      const left = x(edgeTime(clip, { ...edge, side: "end" }));
      const right = x(edgeTime(clip, { ...edge, side: "start" }));
      context.fillRect(left, 0, right - left, height);
      const root = this.canvas.parentElement!;
      root.style.setProperty("--left", `${(left / width) * 100}%`);
      root.style.setProperty("--right", `${(right / width) * 100}%`);
      return;
    }
    for (const p of parts(clip)) context.fillRect(x(p.start), 0, x(p.end) - x(p.start), height);
    context.fillStyle = cssVar("--accent");
    for (const side of ["start", "end"] as const) context.fillRect(x(edgeTime(clip, { ...edge, side })) - EDGE_WIDTH / 2, 0, EDGE_WIDTH, height);
  }

  /** The loudest sample for each pixel column. */
  private peaks(from: number, to: number, columns: number) {
    if (to - from > 60 && this.overview) {
      const { peaks, duration } = this.overview;
      return Array.from({ length: columns }, (_, i) => peaks[Math.floor(((from + ((to - from) * i) / columns) * peaks.length) / duration)] ?? 0);
    }
    if (!this.audio || to - from > 60) return [];
    const { buffer, offset } = this.audio;
    const samples = buffer.getChannelData(0);
    const sampleAt = (column: number) => (from - offset + ((to - from) * column) / columns) * buffer.sampleRate;
    return Array.from({ length: columns }, (_, column) => {
      let peak = 0;
      for (let i = Math.floor(sampleAt(column)); i < sampleAt(column + 1); i++) peak = Math.max(peak, Math.abs(samples[i] || 0));
      return peak;
    });
  }
}

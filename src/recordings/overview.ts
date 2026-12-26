// The waveform of the whole recording, with speakers, used passages, selection, hits,
// markers and the playhead drawn on it.
import { speakerColor } from "../speakers";
import { cssVar } from "../util";
import { audio, type OpenRecording, open } from "./context";
import { columns, type Loudness, loudest, type Range, shown } from "./zoom";

const SPEAKER_BAND = 5; // height of the speaker colours at the bottom
const BOTTOM = SPEAKER_BAND + 2;

/** One drawing of the waveform: the canvas, its size, and where a time sits on it. */
interface Plot {
  g: CanvasRenderingContext2D;
  width: number;
  height: number;
  range: Range; // the seconds it shows
  x: (time: number) => number;
}

export function drawOverview() {
  const canvas = document.getElementById("ovCanvas") as HTMLCanvasElement | null;
  if (!canvas || !open?.duration) return;
  const r = open;
  const plot = preparePlot(canvas, shown(r.zoom, r.duration));
  drawSpeakers(plot, r);
  drawUsed(plot, r);
  drawVisible(plot, r);
  const selected = drawSelection(plot, r);
  drawWave(plot, r, selected);
  drawHits(plot, r);
  drawMarkers(plot, r);
  plot.g.fillStyle = cssVar("--accent");
  plot.g.fillRect(plot.x(audio.currentTime) - 0.75, 0, 1.5, plot.height); // playhead
}

function preparePlot(canvas: HTMLCanvasElement, range: Range): Plot {
  const scale = devicePixelRatio || 1;
  const { clientWidth: width, clientHeight: height } = canvas;
  const pixels = [Math.round(width * scale), Math.round(height * scale)];
  if (canvas.width !== pixels[0] || canvas.height !== pixels[1]) [canvas.width, canvas.height] = pixels;
  const g = canvas.getContext("2d")!;
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.clearRect(0, 0, width, height);
  const [from, to] = range;
  return { g, width, height, range, x: (time) => ((time - from) / (to - from)) * width };
}

function drawSpeakers({ g, height, x }: Plot, { speakers, paragraphs, words }: OpenRecording) {
  if (speakers.length < 2) return;
  g.globalAlpha = 0.7;
  for (const p of paragraphs) {
    if (!p.speaker) continue;
    const from = x(words[p.first][1]);
    g.fillStyle = speakerColor(p.speaker);
    g.fillRect(from, height - SPEAKER_BAND, Math.max(1, x(words[p.last][2]) - from), SPEAKER_BAND);
  }
  g.globalAlpha = 1;
}

function drawUsed({ g, height, x }: Plot, { used }: OpenRecording) {
  g.fillStyle = cssVar("--used");
  for (const [from, to] of used) g.fillRect(x(from), 0, Math.max(2, x(to) - x(from)), height - BOTTOM);
}

/** The part of the transcript that is on screen. */
function drawVisible({ g, height, x }: Plot, { words }: OpenRecording) {
  const range = visibleWords();
  if (!range) return;
  const from = x(words[range[0]][1]);
  g.fillStyle = cssVar("--fill");
  g.fillRect(from, 0, Math.max(3, x(words[range[1]][2]) - from), height - BOTTOM);
}

function visibleWords(): [number, number] | null {
  const box = document.getElementById("transcript");
  if (!box) return null;
  const frame = box.getBoundingClientRect();
  const visible = [...box.querySelectorAll<HTMLElement>(".chunk[data-on] .para")].filter((p) => {
    const r = p.getBoundingClientRect();
    return r.bottom >= frame.top && r.top <= frame.bottom;
  });
  if (!visible.length) return null;
  return [Number(visible[0].dataset.first), Number(visible.at(-1)!.dataset.last)];
}

/** Selected words as a band; returns its left and right edge. */
function drawSelection({ g, height, x }: Plot, { selection, words }: OpenRecording): [number, number] | null {
  if (!selection) return null;
  const from = x(words[selection.first][1]);
  const to = Math.max(from + 3, x(words[selection.last][2]));
  g.fillStyle = cssVar("--accent-mid");
  g.fillRect(from, 0, to - from, height - BOTTOM);
  g.fillStyle = cssVar("--accent");
  g.fillRect(from, 0, 1.5, height - BOTTOM);
  g.fillRect(to - 1.5, 0, 1.5, height - BOTTOM);
  return [from, to];
}

function drawWave(plot: Plot, r: OpenRecording, selected: [number, number] | null) {
  const { g, width, height } = plot;
  const top = 6;
  const waveHeight = height - top - SPEAKER_BAND - 8;
  const middle = top + waveHeight / 2;
  g.fillStyle = cssVar("--wave");
  if (!r.peaks.length) return g.fillRect(0, middle, width, 1);
  const shape = envelope(plot, r, middle, waveHeight);
  g.fill(shape);
  if (!selected) return;
  g.save();
  g.beginPath();
  g.rect(selected[0], 0, selected[1] - selected[0], height);
  g.clip();
  g.fillStyle = cssVar("--accent");
  g.fill(shape);
  g.restore();
}

const tops = new WeakMap<object, number>(); // judging the loudness on every frame would be slow
function topOf(overview: Loudness) {
  const known = tops.get(overview.values);
  if (known) return known;
  const top = loudest(overview);
  tops.set(overview.values, top);
  return top;
}

/** The waveform as one calm filled shape: the loudest peak per 2 px, joined by soft curves. */
function envelope({ width, range, x }: Plot, { peaks, duration, zoom, detail }: OpenRecording, mid: number, height: number): Path2D {
  const overview = { values: peaks, seconds: duration / peaks.length, start: 0 };
  const top = topOf(overview);
  const line = columns((zoom && detail.for(zoom)) || overview, range, Math.max(2, Math.round(width / 2)));
  const points = line.map((c) => [x(c.time), Math.max(0.5, (Math.min(1, c.peak / top) * height) / 2)]);
  const path = new Path2D();
  path.moveTo(points[0][0], mid);
  const edge = (side: number) => {
    for (let i = 1; i < points.length; i++) {
      const [[x0, h0], [x1, h1]] = [points[i - 1], points[i]];
      path.quadraticCurveTo(x0, mid + side * h0, (x0 + x1) / 2, mid + (side * (h0 + h1)) / 2);
    }
    path.lineTo(points.at(-1)![0], mid);
  };
  edge(-1);
  points.reverse();
  edge(1);
  path.closePath();
  return path;
}

function drawHits({ g, x }: Plot, { hits, words }: OpenRecording) {
  g.fillStyle = cssVar("--hit");
  for (const i of hits.at) g.fillRect(x(words[i][1]) - 0.75, 0, 1.5, 8);
}

function drawMarkers({ g, height, x }: Plot, { markers }: OpenRecording) {
  g.fillStyle = cssVar("--accent");
  for (const m of markers) {
    const at = x(m.t);
    g.beginPath();
    g.moveTo(at - 4, 0);
    g.lineTo(at + 4, 0);
    g.lineTo(at, 6);
    g.fill();
    g.fillRect(at - 0.5, 0, 1, height - BOTTOM);
  }
}

// Every rule for zooming and moving the waveform, as pure functions. It behaves like the one in AV Mapper.

/** From and to, in seconds. */
export type Range = [number, number];

/** The loudness of a recording, or of a part from `start` on: one value from 0 to 1 for every so many seconds. */
export interface Loudness {
  values: ArrayLike<number>;
  seconds: number;
  start: number;
}

const SHORTEST = 2; // seconds; closer than that is no help
const ALL = 0.995; // from this share on it is the whole recording
const SLOWDOWN = 0.85; // what is left of the way to the middle after every frame
const FAINT = 0.06; // quieter recordings stay small, or their noise would look like speech
const SAMPLES = 2000; // stretches to judge the loudness by

const between = (low: number, value: number, high: number) => Math.max(low, Math.min(high, value));

export const shown = (zoom: Range | null, duration: number): Range => zoom || [0, duration];

/** A window inside the recording; null shows everything. */
export function windowAt(from: number, size: number, duration: number): Range | null {
  const wide = Math.max(SHORTEST, size);
  if (wide >= duration * ALL) return null;
  const start = between(0, from, duration - wide);
  return [start, start + wide];
}

/** Zooms to the playhead, wherever the pointer is: closer up it moves to the middle, also after scrolling away. */
export function zoomed(zoom: Range | null, now: number, factor: number, duration: number) {
  const [from, to] = shown(zoom, duration);
  const size = Math.max(SHORTEST, (to - from) / factor);
  const share = between(0.02, (now - from) / (to - from), 0.98);
  return windowAt(now - size * (0.5 + (share - 0.5) / Math.max(1, factor)), size, duration);
}

/** Turns the page if the playhead is not in the window. */
export function paged(zoom: Range | null, now: number, duration: number) {
  if (!zoom || (now >= zoom[0] && now <= zoom[1])) return zoom;
  const size = zoom[1] - zoom[0];
  return windowAt(now - size * 0.1, size, duration);
}

/** One frame while it plays: the playhead glides to the middle and the waveform runs below it. `lag` is the way left. */
export function centred(zoom: Range, now: number, duration: number, lag?: number) {
  const size = zoom[1] - zoom[0];
  const target = between(0, now - size / 2, duration - size);
  let left = lag ?? zoom[0] - target;
  if (lag !== undefined) left = Math.abs(lag) < size / 1000 ? 0 : lag * SLOWDOWN;
  return { range: windowAt(target + left, size, duration), lag: left };
}

/** The loudest value per column. The columns belong to the recording, not to the window, so moving keeps their shape. */
export function columns({ values, seconds, start }: Loudness, [from, to]: Range, count: number) {
  const step = Math.max(seconds, (to - from) / count);
  const found: { time: number; peak: number }[] = [];
  for (let k = Math.floor(from / step) - 1; (k - 0.5) * step < to; k++) {
    const peak = loudestBetween(values, (k * step - start) / seconds, ((k + 1) * step - start) / seconds);
    found.push({ time: (k + 0.5) * step, peak });
  }
  return found;
}

/** Whether a part has all of a window; the last value may be cut short. */
export const covers = ({ values, seconds, start }: Loudness, [from, to]: Range) => from >= start && to <= start + (values.length + 1) * seconds;

function loudestBetween(values: ArrayLike<number>, from: number, to: number) {
  const rounding = 1e-6;
  const end = Math.min(values.length, Math.floor(to + rounding));
  let peak = 0;
  for (let i = Math.max(0, Math.floor(from + rounding)); i < end; i++) peak = Math.max(peak, values[i]);
  return peak;
}

/** What fills the height of the waveform. A single knock must not flatten the speech. */
export function loudest({ values }: Loudness) {
  const length = Math.max(1, values.length / SAMPLES);
  const peaks = Array.from({ length: Math.floor(values.length / length) }, (_, i) => loudestBetween(values, i * length, (i + 1) * length));
  return Math.max(FAINT, peaks.sort((a, b) => a - b)[Math.floor((peaks.length - 1) * 0.995)] ?? 0);
}

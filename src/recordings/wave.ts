// Zooming and moving the waveform: pinch, swipe, keys, and following the playhead.
import { $ } from "../util";
import { audio, open, wordAt } from "./context";
import { drawOverview } from "./overview";
import { scrollToWord, setFollow } from "./transcript";
import { centred, paged, type Range, shown, windowAt, zoomed } from "./zoom";

/** Safari and the Mac app report a pinch this way; TypeScript does not know it. */
type GestureEvent = Event & { scale: number };

const LINE = 16; // pixels, for mice that scroll in lines

let follows = true; // the waveform moves along with the playhead, until someone swipes away
let lag: number | undefined; // seconds until the playhead is in the middle
let redraw = 0;

/** For every opened recording. */
export function initWave(overview: HTMLElement, seek: (time: number, scroll: boolean) => void) {
  follows = true;
  lag = undefined;
  overview.addEventListener("wheel", (e) => {
    e.preventDefault(); // neither zooms the page nor goes back in the browser
    if (!open?.duration) return;
    // Chromium and Firefox report a pinch as a wheel with Ctrl
    if (e.ctrlKey) return zoomBy(Math.exp(-e.deltaY / 100));
    const pixels = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE : 1);
    const by = pixels / overview.clientWidth;
    if (open.zoom) swipe(open.zoom, by);
    else if (audio.paused) seek(audio.currentTime + (by / 4) * open.duration, true); // nothing to move, so the playhead moves
  });
  initPinch(overview);
  const all = $("#ovAll");
  all.onpointerdown = (e) => e.stopPropagation(); // the waveform below would jump
  all.onclick = showAll;
}

function initPinch(overview: HTMLElement) {
  let last = 1;
  overview.addEventListener("gesturestart", (e) => {
    e.preventDefault();
    last = 1;
  });
  overview.addEventListener("gesturechange", (e) => {
    e.preventDefault();
    const { scale } = e as GestureEvent;
    zoomBy((scale / last) ** 2); // twice as fast as the fingers, as in AV Mapper
    last = scale;
  });
}

export function zoomBy(factor: number) {
  if (!open?.duration) return;
  followPlayhead();
  setZoom(zoomed(open.zoom, audio.currentTime, factor, open.duration));
  setFollow(true);
  if (open.now >= 0) scrollToWord(open.now, false);
}

export const showAll = () => setZoom(null);

/** Moves the window, and the transcript with it. */
function swipe(zoom: Range, by: number) {
  const { duration, words } = open!;
  const size = zoom[1] - zoom[0];
  follows = false;
  setZoom(windowAt(zoom[0] + by * size, size, duration));
  if (!audio.paused) setFollow(false);
  const [from, to] = shown(open!.zoom, duration);
  const word = wordAt(words, (from + to) / 2);
  if (word >= 0) scrollToWord(word, false);
}

function setZoom(zoom: Range | null) {
  open!.zoom = zoom;
  if (zoom) open!.detail.want(zoom);
  $("#ovAll").hidden = !zoom;
  cancelAnimationFrame(redraw);
  redraw = requestAnimationFrame(drawOverview);
}

function followPlayhead() {
  follows = true;
  lag = undefined;
}

/** After a jump and when it starts to play. */
export function showPlayhead() {
  if (!open) return;
  followPlayhead();
  open.zoom = paged(open.zoom, audio.currentTime, open.duration);
  if (open.zoom) open.detail.want(open.zoom);
}

/** On every frame while it plays. */
export function glide() {
  if (!open?.zoom || !follows) return;
  const next = centred(open.zoom, audio.currentTime, open.duration, lag);
  open.zoom = next.range;
  lag = next.lag;
  if (open.zoom) open.detail.want(open.zoom);
}

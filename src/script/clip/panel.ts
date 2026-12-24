// The cut panel under a clip: waveform, moving an edge by dragging while listening, and the preview.
import { stopSound } from "../../audio/output";
import { isPlaying, playParts } from "../../audio/playback";
import type { Word } from "../../audio/recordings";
import { Scrubber } from "../../audio/scrubber";
import { $, message } from "../../util";
import { type ClipAttrs, type Edge, edgeTime, hasCut, moveEdge, previewParts } from "./model";
import { lengthOf, visibleRange, Waveform } from "./waveform";

/** What the panel needs from its clip. */
export interface ClipHost {
  readonly dom: HTMLElement;
  readonly words: Word[];
  readonly clip: ClipAttrs; // as it is shown, also in the middle of a drag
  showDraft(draft: ClipAttrs | null): void;
  commit(clip: ClipAttrs): void;
}

const HTML = `<span class="cutInside"><span class="cutBody">
<span class="innerEdges" hidden><button type="button" data-inner="end" aria-label="Adjust end before cut" title="Click to edit · drag to scrub">◂ End before cut</button><button type="button" data-inner="start" aria-label="Adjust start after cut" title="Click to edit · drag to scrub">Start after cut ▸</button></span>
<canvas width="800" height="100" aria-label="Audio waveform"></canvas>
<span class="cutTools"><button type="button" class="cutPreview" aria-label="Preview this boundary">▶ Preview</button></span>
<span class="cutStatus" role="status"></span>
</span></span>`;

const PIXELS_PER_SECOND = 100; // dragging a handle
const SCRUB_SECONDS = 0.24;
const UNFOLD = 220; // milliseconds
const HINT = "Drag to scrub · Preview to listen";
const CUT_HINT = "Set both sides of the cut · Preview to hear the transition";

export class CutPanel {
  readonly element = document.createElement("span");
  private readonly canvas: HTMLCanvasElement;
  private readonly waveform: Waveform;
  private edge: Edge = { side: "start", cut: null };
  private dragging = false;

  constructor(private readonly host: ClipHost) {
    this.element.className = "cutPanel";
    this.element.innerHTML = HTML;
    this.canvas = $<HTMLCanvasElement>("canvas", this.element);
    this.waveform = new Waveform(this.canvas);
    this.canvas.addEventListener("pointerdown", (e) => this.drag(e, this.edge, true));
    for (const button of this.element.querySelectorAll<HTMLElement>("[data-inner]")) {
      this.onEdge(button, () => ({ side: button.dataset.inner as Edge["side"], cut: this.edge.cut }));
    }
    $(".cutPreview", this.element).addEventListener("click", () => this.preview());
  }

  get isOpen() {
    return this.host.dom.classList.contains("open");
  }

  /** Makes a button move an edge: drag it to scrub, click it to open the panel. */
  onEdge(button: HTMLElement, edge: () => Edge) {
    button.addEventListener("pointerdown", (e) => this.drag(e, edge()));
    button.addEventListener("click", (e) => e.detail === 0 && this.open(edge())); // pressed with the keyboard
  }

  open(edge: Edge) {
    const wasOpen = this.isOpen;
    this.show(edge);
    if (!wasOpen) this.scrollIntoView();
  }

  close() {
    if (!this.isOpen) return;
    this.host.dom.classList.remove("open");
    this.edge = { side: "start", cut: null };
    stopSound();
  }

  /** A click elsewhere closes the panel, letting go of the mouse after a drag does not. */
  closeUnlessDragging() {
    if (!this.dragging) this.close();
  }

  /** Draws the clip as it is now. */
  refresh() {
    if (!this.isOpen) return;
    const { clip } = this.host;
    if (this.edge.cut !== null && !hasCut(clip, this.edge.cut)) return this.close(); // the cut was undone
    this.waveform.draw(clip, this.edge);
    this.waveform.load(clip, this.edge).then(
      () => this.isOpen && this.waveform.draw(this.host.clip, this.edge),
      (e) => this.status(message(e)),
    );
  }

  private show(edge: Edge) {
    this.edge = edge;
    this.host.dom.classList.add("open");
    $(".innerEdges", this.element).hidden = edge.cut === null;
    for (const b of this.element.querySelectorAll<HTMLElement>("[data-inner]")) b.classList.toggle("on", b.dataset.inner === edge.side);
    this.status(edge.cut === null ? HINT : CUT_HINT);
    this.refresh();
  }

  /** The panel unfolds below the words, maybe below the window. */
  private scrollIntoView() {
    setTimeout(() => this.isOpen && this.element.scrollIntoView({ block: "nearest", behavior: "smooth" }), UNFOLD);
  }

  private status(text: string) {
    $(".cutStatus", this.element).textContent = text;
  }

  // ---------- moving an edge ----------
  private drag(down: PointerEvent, edge: Edge, onWaveform = false) {
    if (down.button !== 0) return;
    down.preventDefault();
    const { host } = this;
    const wasOpen = this.isOpen;
    const original = host.clip;
    const origin = edgeTime(original, edge);
    const toTime = onWaveform ? this.waveformTime(original, edge) : (x: number) => origin + (x - down.clientX) / PIXELS_PER_SECOND;
    let draft: ClipAttrs | null = null;
    this.dragging = true;
    this.show(edge);
    const scrubber = new Scrubber(original.source, (e) => this.status(message(e)));
    scrub(scrubber, original, edge);

    const gesture = new AbortController();
    const target = down.currentTarget as HTMLElement;
    target.setPointerCapture(down.pointerId);
    const finish = (commit: boolean) => {
      gesture.abort();
      scrubber.stop();
      this.dragging = false;
      host.showDraft(null);
      if (commit && draft) host.commit(draft);
      if (!wasOpen && (draft || !commit)) this.close();
      else if (!wasOpen) this.scrollIntoView(); // only clicked: stays open
      this.refresh();
    };
    const move = (e: PointerEvent) => {
      if (!draft && e.clientX === down.clientX) return;
      draft = moveEdge(original, edge, toTime(e.clientX), lengthOf(original), host.words);
      host.showDraft(draft);
      scrub(scrubber, draft, edge);
    };
    const { signal } = gesture;
    target.addEventListener("pointermove", move, { signal });
    target.addEventListener("pointerup", () => finish(true), { signal });
    target.addEventListener("pointercancel", () => finish(false), { signal });
  }

  /** From a mouse position on the waveform to seconds, as it looked when the drag began. */
  private waveformTime(clip: ClipAttrs, edge: Edge) {
    const { from, to } = visibleRange(clip, edge);
    const { left, width } = this.canvas.getBoundingClientRect();
    return (x: number) => from + ((x - left) / width) * (to - from);
  }

  // ---------- preview ----------
  private preview() {
    if (isPlaying()) return stopSound();
    const button = $(".cutPreview", this.element);
    const { clip } = this.host;
    const { side, cut } = this.edge;
    button.textContent = "■ Stop";
    this.status(cut !== null ? "Hearing the transition across the cut" : `Hearing the ${side} you keep`);
    playParts(
      { source: clip.source, parts: previewParts(clip, this.edge) },
      {
        onStop: () => {
          button.textContent = "▶ Preview";
          this.status(cut === null ? HINT : CUT_HINT);
        },
        onError: (e) => this.status(message(e)),
      },
    );
  }
}

/** Lets the kept side of the edge sound. */
function scrub(scrubber: Scrubber, clip: ClipAttrs, edge: Edge) {
  const time = edgeTime(clip, edge);
  if (edge.side === "start") scrubber.update(time, Math.min(clip.end, time + SCRUB_SECONDS));
  else scrubber.update(Math.max(clip.start, time - SCRUB_SECONDS), time);
}

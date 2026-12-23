// Audio pill NodeView: a clip of a recording shown as an inline pill in the script.
import { speakerColor } from "./tiles";
// Click to open the cut panel (waveform, scrubbing, edges), drag to move, Space to play.
import { closeHistory } from "@tiptap/pm/history";
import { NodeSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";
import { active as playing, createScrubber, loadWindow, playItems, onSourceLoaded, parts, pillWords, sourceDuration, stopPlayback, type Part, type PillWord } from "./audio";

export function validClip(a: any) {
  return (
    !!a &&
    typeof a.source === "string" &&
    !!a.source &&
    typeof a.text === "string" &&
    Number.isFinite(a.start) &&
    Number.isFinite(a.end) &&
    a.start >= 0 &&
    a.end > a.start &&
    (!a.segments ||
      (Array.isArray(a.segments) &&
        a.segments.length > 0 &&
        a.segments.every(
          (p: any, i: number) =>
            Number.isFinite(p.start) && Number.isFinite(p.end) && p.start >= a.start && p.end <= a.end && p.end > p.start && (!i || p.start >= a.segments[i - 1].end),
        )))
  );
}


function withParts(a: any, ps: Part[], words: PillWord[]) {
  return {
    ...a,
    start: ps[0].start,
    end: ps[ps.length - 1].end,
    segments: ps,
    // sounds without a transcript keep their name as text
    text: words.length
      ? words
          .filter((w) => ps.some((p) => w.end > p.start && w.start < p.end))
          .map((w) => w.word.trim())
          .join(" ")
      : a.text,
  };
}

export function pillNodeView(initial: PMNode, v: EditorView, getPos: () => number | undefined) {
  let words = pillWords(initial.attrs);
  let scrubber: ReturnType<typeof createScrubber> | null = null;
  const duration = () => sourceDuration(node.attrs.source) || Math.max(node.attrs.end + 30, 1);
  const stopAudio = () => {
    scrubber?.stop();
    scrubber = null;
    stopPlayback();
  };
  let offset = 0,
    cutIndex: number | null = null;
  const edgePart = (a: any, edge: "start" | "end") =>
    cutIndex === null ? (edge === "start" ? 0 : parts(a).length - 1) : edge === "end" ? cutIndex : cutIndex + 1;
  const edgeTime = (a: any, edge: "start" | "end") => parts(a)[edgePart(a, edge)]?.[edge] ?? a[edge];
  let node = initial,
    draft: any = null,
    active: "start" | "end" = "start",
    decoded: AudioBuffer | null = null,
    dead = false,
    dragging = false,
    suppressClick = false;
  const selected = new Set<number>(),
    dom = document.createElement("span");
  dom.className = "audioPill";
  dom.contentEditable = "false";
  // pills move only with our own pointer drag, never with the browser's native drag
  dom.addEventListener("dragstart", (e) => e.preventDefault());
  dom.innerHTML =
    '<button class="edge" data-edge="start" aria-label="Adjust audio start"></button><span class="pillLabel" tabindex="0" aria-label="Select audio words"></span><button class="edge" data-edge="end" aria-label="Adjust audio end"></button><span class="cutPanel"><span class="cutInside"><span class="cutBody"><span class="innerEdges" hidden><button data-inner="end" aria-label="Adjust end before cut" title="Click to edit · drag to scrub">◂ End before cut</button><button data-inner="start" aria-label="Adjust start after cut" title="Click to edit · drag to scrub">Start after cut ▸</button></span><canvas width="800" height="100" aria-label="Audio waveform"></canvas><span class="words"></span><span class="actions"><label>Start <input aria-label="Start time" type="number" step="0.01" min="0"></label><label>End <input aria-label="End time" type="number" step="0.01" min="0"></label><button class="cutWords">Cut selected words</button><button class="close">Close</button></span><span class="cutTools"><button type="button" class="cutPreview" aria-label="Preview this boundary">▶ Preview</button></span><span class="cutStatus" role="status"></span></span></span></span>';
  const q = (s: string) => dom.querySelector(s) as any,
    canvas = q("canvas") as HTMLCanvasElement;
  const status = (s: string) => (q(".cutStatus").textContent = s);
  const current = () => draft || node.attrs;
  function commit(a: any) {
    if (!validClip(a)) return status("Invalid audio boundaries");
    const pos = getPos();
    if (typeof pos !== "number") return;
    v.dispatch(closeHistory(v.state.tr.setNodeMarkup(pos, undefined, a)));
    v.dispatch(closeHistory(v.state.tr));
  }
  function boundary(edge: "start" | "end", time: number) {
    const a = structuredClone(current()),
      ps = parts(a).map((p) => ({ ...p }));
    const index = edgePart(a, edge),
      p = ps[index];
    if (edge === "start") p.start = Math.max(index ? ps[index - 1].end : 0, Math.min(time, p.end - 0.02));
    else p.end = Math.min(index < ps.length - 1 ? ps[index + 1].start : duration(), Math.max(time, p.start + 0.02));
    a.start = ps[0].start;
    a.end = ps[ps.length - 1].end;
    a.segments = ps;
    if (words.length)
      a.text = words
        .filter((w) => ps.some((p) => w.end > p.start && w.start < p.end))
        .map((w) => w.word.trim())
        .join(" ");
    return a;
  }
  function draw() {
    const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name);
    const a = current(),
      ctx = canvas.getContext("2d")!,
      from = Math.max(0, edgeTime(a, active) - 3),
      to = Math.min(duration(), edgeTime(a, active) + 3),
      w = canvas.width,
      h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (decoded) {
      const samples = decoded.getChannelData(0);
      ctx.fillStyle = css("--wave");
      for (let x = 0; x < w; x++) {
        const lo = Math.floor((from - offset + ((to - from) * x) / w) * decoded.sampleRate),
          hi = Math.ceil((from - offset + ((to - from) * (x + 1)) / w) * decoded.sampleRate);
        let peak = 0;
        for (let i = lo; i < hi; i++) peak = Math.max(peak, Math.abs(samples[i] || 0));
        ctx.fillRect(x, h / 2 - (peak * h) / 2, 1, Math.max(1, peak * h));
      }
    }
    ctx.fillStyle = css("--accent-soft");
    for (const p of parts(a)) ctx.fillRect(((p.start - from) / (to - from)) * w, 0, ((p.end - p.start) / (to - from)) * w, h);
    ctx.fillStyle = css("--accent");
    for (const t of [edgeTime(a, "start"), edgeTime(a, "end")]) ctx.fillRect(((t - from) / (to - from)) * w - 2, 0, 4, h);
  }
  function render() {
    const a = current();
    dom.dataset.block = a.meta?.id || "";
    // the pill takes its speaker's colour: the clip's own speaker, else the one speaker of its words
    const inClip = words.filter((w) => parts(a).some((p) => w.end > p.start && w.start < p.end) && w.speaker);
    const spks = new Set(inClip.map((w) => w.speaker));
    const spk = a.speaker || (spks.size === 1 ? [...spks][0] : null);
    if (spk) dom.style.setProperty("--spk", speakerColor(spk)!);
    else dom.style.removeProperty("--spk");
    const label = q(".pillLabel");
    label.replaceChildren();
    dom.querySelector(".audioSeekCaret")?.remove();
    delete dom.dataset.seekStart;
    const spoken = words
        .filter((w) => parts(a).some((p) => w.end > p.start && w.start < p.end))
        .map((w) => w.word.trim())
        .join(" "),
      normal = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    let prior = -1,
      lastSpeaker: string | null = null,
      lastTimecode = -Infinity,
      paragraphStart = -1,
      paragraphWords = 0;
    const aligned = normal(spoken) === normal(a.text);
    (aligned ? words : []).forEach((w, i) => {
      const segment = parts(a).findIndex((p) => w.end > p.start && w.start < p.end);
      if (segment < 0) return;
      if (prior >= 0 && prior !== segment) {
        const gap = document.createElement("button");
        gap.type = "button";
        gap.className = "cutGap";
        gap.textContent = " ⋮ ";
        gap.setAttribute("aria-label", "Edit cut boundaries");
        const index = prior;
        gap.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          cutIndex = index;
          void open("end");
        };
        label.append(gap);
      }
      const speaker = w.speakerName ?? w.speaker ?? null;
      const markSpeaker = (element: HTMLElement) => {
        if (!speaker) return;
        element.dataset.speaker = String(w.speaker ?? speaker);
        element.style.setProperty("--spk", speakerColor(w.speaker ?? speaker)!);
      };
      const changed = speaker !== lastSpeaker,
        elapsed = paragraphStart < 0 ? 0 : w.start - paragraphStart;
      if (paragraphStart < 0 || changed || ((elapsed >= 60 || paragraphWords >= 100) && /[.!?]$/.test(words[i - 1]?.word?.trim() || ""))) {
        if (paragraphStart >= 0) label.append(document.createElement("br"), document.createElement("br"));
        const showTime = w.start - lastTimecode >= 300;
        if (showTime || (speaker && changed)) {
          if (showTime) lastTimecode = w.start;
          const heading = document.createElement("span");
          heading.className = "audioParagraphLabel";
          markSpeaker(heading);
          const time = [Math.floor(w.start / 3600), Math.floor(w.start / 60) % 60, Math.floor(w.start) % 60].map((n) => String(n).padStart(2, "0")).join(":");
          heading.dataset.label = [speaker, showTime ? time : null].filter(Boolean).join(" · ");
          heading.setAttribute("aria-label", heading.dataset.label);
          label.append(heading);
        }
        paragraphStart = w.start;
        paragraphWords = 0;
      }
      lastSpeaker = speaker;
      paragraphWords++;
      const word = document.createElement("span");
      word.className = "inlineWord";
      word.dataset.word = String(i);
      word.dataset.start = String(w.start);
      word.dataset.end = String(w.end);
      word.textContent = w.word.trim();
      markSpeaker(word);
      Object.assign(word.style, a.meta?.wordStyles?.[w.start + ":" + w.end] || {});
      label.append(word, document.createTextNode(" "));
      prior = segment;
    });
    if (!label.textContent) {
      const sentences = a.text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [a.text];
      let size = 0;
      sentences.forEach((sentence: string) => {
        if (size >= 360) {
          label.append(document.createElement("br"), document.createElement("br"));
          size = 0;
        }
        label.append(document.createTextNode(sentence));
        size += sentence.length;
      });
    }
    q('input[aria-label="Start time"]').value = a.start.toFixed(2);
    q('input[aria-label="End time"]').value = a.end.toFixed(2);
    const list = q(".words");
    list.replaceChildren();
    words.forEach((w, i) => {
      if (!parts(a).some((p) => w.start >= p.start - 0.001 && w.end <= p.end + 0.001)) return;
      const b = document.createElement("button");
      b.className = "word";
      b.textContent = w.word.trim();
      b.setAttribute("aria-pressed", String(selected.has(i)));
      b.onclick = () => {
        selected.has(i) ? selected.delete(i) : selected.add(i);
        render();
      };
      list.append(b);
    });
    draw();
  }
  async function open(edge: "start" | "end") {
    active = edge;
    markEdge();
    q(".innerEdges").hidden = cutIndex === null;
    const wasOpen = dom.classList.contains("open");
    dom.classList.add("open");
    render();
    // keep the opened waveform in view (it unfolds below the words)
    if (!wasOpen && !dragging) setTimeout(() => !dead && q(".cutPanel").scrollIntoView({ block: "nearest", behavior: "smooth" }), 220);
    status("Loading waveform…");
    try {
      const a = current(),
        win = await loadWindow(a.source, Math.max(0, edgeTime(a, edge) - 3), Math.min(duration(), edgeTime(a, edge) + 3));
      decoded = win.buffer;
      offset = win.offset;
      if (dead) return;
      draw();
      status("Drag a boundary to scrub · select words to cut");
    } catch (e) {
      if (!dead) status(String((e as Error).message || e));
    }
  }
  function close() {
    dom.classList.remove("open");
    cutIndex = null;
    q(".innerEdges").hidden = true;
    selected.clear();
    stopAudio();
    render();
  }
  function scrub(a: any) {
    const ps = parts(a),
      p = ps[edgePart(a, active)];
    const start = active === "start" ? p.start : Math.max(p.start, p.end - 0.24);
    scrubber?.update(start, Math.min(p.end, start + 0.24));
  }
  function drag(e: PointerEvent, edge: "start" | "end", wave = false) {
    e.preventDefault();
    // An open panel (cut ⋮ or a clicked edge) stays open after the drag, so both cut edges can be set in turn.
    const sticky = dom.classList.contains("open");
    active = edge;
    markEdge();
    draft = structuredClone(node.attrs);
    dragging = true;
    scrubber = createScrubber(node.attrs.source, (err) => status(String(err)));
    scrub(draft);
    void open(edge);
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const origin = e.clientX,
      startTime = edgeTime(draft, edge),
      rect = canvas.getBoundingClientRect(),
      from = Math.max(0, startTime - 3),
      to = Math.min(duration(), startTime + 3);
    const move = (ev: PointerEvent) => {
      const t = wave ? from + ((ev.clientX - rect.left) / rect.width) * (to - from) : startTime + (ev.clientX - origin) / 100;
      draft = boundary(edge, t);
      render();
      scrub(draft);
    };
    const end = (ev: PointerEvent) => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", end);
      target.removeEventListener("pointercancel", cancel);
      const a = draft;
      draft = null;
      dragging = false;
      suppressClick = ev.clientX !== origin;
      if (suppressClick) commit(a);
      if (sticky) {
        render();
        status(cutIndex !== null ? "Set both sides of the cut · Preview to hear the transition" : "Drag to scrub · Preview to listen");
      } else close();
      render();
    };
    const cancel = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", end);
      target.removeEventListener("pointercancel", cancel);
      draft = null;
      dragging = false;
      if (!sticky) close();
      render();
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", end);
    target.addEventListener("pointercancel", cancel);
  }
  for (const edge of ["start", "end"] as const) {
    q(`[data-edge=${edge}]`).onpointerdown = (e: PointerEvent) => {
      cutIndex = null;
      drag(e, edge);
    };
    q(`[data-edge=${edge}]`).onclick = (e: MouseEvent) => {
      if (!dragging && !suppressClick) {
        cutIndex = null;
        void open(edge);
      }
      suppressClick = false;
    };
    q(`input[aria-label="${edge === "start" ? "Start" : "End"} time"]`).onchange = (e: any) => {
      const n = Number(e.target.value);
      if (Number.isFinite(n)) commit(boundary(edge, n));
      render();
    };
  }
  // Text clicks only select; trimming opens from the region handles.
  q(".pillLabel").onclick = (e: MouseEvent) => {
    if (!window.getSelection()?.isCollapsed || (e.target as HTMLElement).closest("button")) return;
    const candidates = Array.from(q(".pillLabel").querySelectorAll(".inlineWord")) as HTMLElement[];
    const word = candidates.sort((a, b) => {
      const distance = (el: HTMLElement) => {
        const r = el.getBoundingClientRect();
        return Math.max(r.top - e.clientY, e.clientY - r.bottom, 0) * 1000 + Math.max(r.left - e.clientX, e.clientX - r.right, 0);
      };
      return distance(a) - distance(b);
    })[0];
    if (!word) return;
    document.querySelectorAll(".audioSeekCaret").forEach((el) => el.remove());
    document.querySelectorAll<HTMLElement>(".audioPill[data-seek-start]").forEach((el) => delete el.dataset.seekStart);
    dom.dataset.seekStart = String(Math.max(node.attrs.start, Number(word.dataset.start)));
    const r = word.getBoundingClientRect(),
      box = dom.getBoundingClientRect();
    const caret = document.createElement("span");
    caret.className = "audioSeekCaret";
    caret.setAttribute("aria-hidden", "true");
    caret.style.cssText = `position:absolute;pointer-events:none;width:2px;background:currentColor;left:${r.left - box.left}px;top:${r.top - box.top}px;height:${r.height}px`;
    dom.append(caret);
    q(".pillLabel").focus({ preventScroll: true });
  };
  // Audio words represent source speech: selection/cuts are allowed, rewriting is not.
  q(".pillLabel").addEventListener("beforeinput", (e: InputEvent) => {
    e.preventDefault();
    e.stopPropagation();
  });
  q(".pillLabel").addEventListener("paste", (e: ClipboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
  });
  function markEdge() {
    dom.querySelectorAll<HTMLElement>("[data-inner]").forEach((b) => b.classList.toggle("on", b.dataset.inner === active));
  }
  for (const edge of ["start", "end"] as const) q(`[data-inner=${edge}]`).onpointerdown = (e: PointerEvent) => drag(e, edge);
  // close an open panel when clicking anywhere outside the pill

  canvas.onpointerdown = (e) => drag(e, active, true);
  // Preview: hear the kept start, the kept end, or the transition across a cut
  q(".cutPreview").onclick = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (playing) return stopPlayback();
    const a = current(),
      ps = parts(a);
    let range: Part[];
    if (cutIndex !== null && ps[cutIndex + 1]) {
      const l = ps[cutIndex],
        r = ps[cutIndex + 1];
      range = [
        { ...l, start: Math.max(l.start, l.end - 0.85) },
        { ...r, end: Math.min(r.end, r.start + 0.85) },
      ];
    } else if (active === "start") range = [{ ...ps[0], end: Math.min(ps[0].end, ps[0].start + 1.5) }];
    else {
      const p = ps[ps.length - 1];
      range = [{ ...p, start: Math.max(p.start, p.end - 1.5) }];
    }
    const btn = q(".cutPreview");
    btn.textContent = "■ Stop";
    status(cutIndex !== null ? "Hearing the transition across the cut" : active === "start" ? "Hearing the start you keep" : "Hearing the end you keep");
    playItems(
      [{ id: "preview", source: a.source, parts: range }],
      () => {},
      () => {
        btn.textContent = "▶ Preview";
        if (!dead) status("Drag a boundary to scrub · Preview to listen");
      },
      (err) => status(String((err as Error).message || err)),
    );
  };
  (dom as any).pillFormat = (command: string, value: string, range: Range) => {
    const chosen = selectedWords(q(".pillLabel"), range);
    if (!chosen.length) return false;
    const a: any = structuredClone(node.attrs);
    a.meta = { ...(a.meta || {}) };
    a.meta.wordStyles = { ...(a.meta.wordStyles || {}) };
    for (const el of chosen) {
      const w = words[Number(el.dataset.word)],
        key = w.start + ":" + w.end,
        style = (a.meta.wordStyles[key] = { ...(a.meta.wordStyles[key] || {}) });
      if (command === "fontSize") style.fontSize = value;
      if (command === "foreColor") style.color = value;
      if (command === "bold") style.fontWeight = style.fontWeight === "bold" ? "normal" : "bold";
      if (command === "italic") style.fontStyle = style.fontStyle === "italic" ? "normal" : "italic";
      if (command === "underline") style.textDecoration = style.textDecoration === "underline" ? "none" : "underline";
      if (command === "strikeThrough") style.textDecoration = style.textDecoration === "line-through" ? "none" : "line-through";
    }
    commit(a);
    return true;
  };
  q(".cutWords").onclick = () => {
    let ps = parts(node.attrs).map((p) => ({ ...p }));
    for (const i of selected) {
      const w = words[i];
      ps = ps.flatMap((p) =>
        w.end <= p.start || w.start >= p.end
          ? [p]
          : [
              { start: p.start, end: Math.min(p.end, w.start) },
              { start: Math.max(p.start, w.end), end: p.end },
            ].filter((p) => p.end - p.start > 0.001),
      );
    }
    if (!ps.length) return status("Keep at least one word, or delete the entire pill in the editor.");
    const a = withParts(node.attrs, ps, words);
    selected.clear();
    commit(a);
    status("Words cut · Undo restores them");
  };
  q(".close").onclick = close;
  dom.onkeydown = (e) => {
    if (e.key === "Backspace" || e.key === "Delete") {
      const selection = window.getSelection();
      if (selection?.rangeCount && selection.toString()) {
        const range = selection.getRangeAt(0);
        if (q(".pillLabel").contains(range.startContainer) && q(".pillLabel").contains(range.endContainer)) {
          selectedWords(q(".pillLabel"), range).forEach((el: HTMLElement) => selected.add(Number(el.dataset.word)));
        }
      }
      e.preventDefault();
      e.stopPropagation();
      if (selected.size) {
        selection?.removeAllRanges();
        q(".cutWords").click();
        q(".pillLabel").focus();
      }
      return;
    }
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
  };
  render();
  const dismiss = new AbortController();
  document.addEventListener(
    "pointerdown",
    (e) => {
      dom.querySelector(".audioSeekCaret")?.remove();
      delete dom.dataset.seekStart;
      if (dom.classList.contains("open") && !dom.contains(e.target as Node) && !dragging) close();
    },
    { signal: dismiss.signal },
  );
  const offLoaded = onSourceLoaded((path) => {
    if (path !== node.attrs.source || dead) return;
    words = pillWords(node.attrs);
    if (!dragging) render();
  });
  // Whole-pill drag from its padding (outside the words)
  dom.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button,input,canvas,.inlineWord,.cutPanel")) return;
    const textNodes = document.createTreeWalker(q(".pillLabel"), NodeFilter.SHOW_TEXT);
    let textNode;
    while ((textNode = textNodes.nextNode())) {
      const range = document.createRange();
      range.selectNodeContents(textNode);
      if (Array.from(range.getClientRects()).some((r) => e.clientX >= r.left - 6 && e.clientX <= r.right + 6 && e.clientY >= r.top - 4 && e.clientY <= r.bottom + 4)) return;
    }
    e.preventDefault();
    e.stopPropagation();
    const pos = getPos();
    if (typeof pos !== "number") return;
    beginWordDrag(v, { pos, snapshot: v.state.doc, movedAttrs: structuredClone(node.attrs), left: null, x: e.clientX, y: e.clientY, whole: true });
  });
  const removeSelectionDrag = selectionDrag(q(".pillLabel"), v, getPos, () => words);
  return {
    dom,
    stopEvent: (e: Event) => e.type === "pointerdown" || !!(e.target as HTMLElement).closest?.("button,input,canvas,.pillLabel"),
    ignoreMutation: () => true,
    update: (next: PMNode) => {
      if (next.type !== node.type) return false;
      node = next;
      words = pillWords(node.attrs);
      if (!dragging) render();
      return true;
    },
    destroy: () => {
      dead = true;
      dismiss.abort();
      offLoaded();
      removeSelectionDrag();
      scrubber?.stop();
    },
  };
}

// ---------- selected words inside a pill (selection-drag.ts) ----------
export function selectedWords(label: HTMLElement, range: Range) {
  const before = range.cloneRange();
  before.selectNodeContents(label);
  before.setEnd(range.startContainer, range.startOffset);
  const from = before.toString().length;
  before.setEnd(range.endContainer, range.endOffset);
  const to = before.toString().length;
  return Array.from(label.querySelectorAll<HTMLElement>("[data-word]")).filter((el) => {
    const prefix = document.createRange();
    prefix.selectNodeContents(label);
    prefix.setEndBefore(el);
    const start = prefix.toString().length;
    return start < to && start + (el.textContent || "").length > from;
  });
}

// Move once on release; cancellation never changes the document.
function selectionDrag(label: HTMLElement, view: EditorView, getPos: () => number | undefined, getWords: () => PillWord[]) {
  const down = (event: PointerEvent) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest("button")) return;
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return;
    const nativeRange = selection.getRangeAt(0);
    if (!nativeRange.intersectsNode(label)) return;
    // Native selections may end on the paragraph beside this read-only atom.
    const range = document.createRange();
    range.selectNodeContents(label);
    if (nativeRange.compareBoundaryPoints(Range.START_TO_START, range) > 0) range.setStart(nativeRange.startContainer, nativeRange.startOffset);
    if (nativeRange.compareBoundaryPoints(Range.END_TO_END, range) < 0) range.setEnd(nativeRange.endContainer, nativeRange.endOffset);
    if (range.collapsed || range.toString().trim() !== selection.toString().trim()) return;
    if (!Array.from(range.getClientRects()).some((r) => event.clientX >= r.left - 5 && event.clientX <= r.right + 5 && event.clientY >= r.top - 4 && event.clientY <= r.bottom + 4)) return;
    const words = getWords();
    const chosen = selectedWords(label, range).map((el) => words[Number(el.dataset.word)]);
    if (!chosen.length) return;
    const pos = getPos();
    if (typeof pos !== "number") return;
    const original = view.state.doc.nodeAt(pos),
      snapshot = view.state.doc;
    if (!original) return;
    const from = chosen[0].start,
      to = chosen[chosen.length - 1].end;
    const picked = parts(original.attrs)
      .map((p) => ({ start: Math.max(from, p.start), end: Math.min(to, p.end) }))
      .filter((p) => p.end > p.start);
    const remaining = parts(original.attrs)
      .flatMap((p) => [
        { start: p.start, end: Math.min(p.end, from) },
        { start: Math.max(p.start, to), end: p.end },
      ])
      .filter((p) => p.end > p.start);
    if (!picked.length) return;
    event.preventDefault();
    event.stopPropagation();
    const movedAttrs = withParts(original.attrs, picked, words);
    movedAttrs.meta = { ...movedAttrs.meta, id: crypto.randomUUID() };
    const left = remaining.length ? withParts(original.attrs, remaining, words) : null;
    if (!validClip(movedAttrs) || (left && !validClip(left))) return;
    beginWordDrag(view, { pos, snapshot, movedAttrs, left, x: event.clientX, y: event.clientY });
  };
  // Audio must never fall back to a native plain-text copy.
  const preventNativeDrag = (event: DragEvent) => event.preventDefault();
  label.addEventListener("dragstart", preventNativeDrag);
  label.addEventListener("pointerdown", down, true);
  return () => {
    cancelWordDrag();
    label.removeEventListener("pointerdown", down, true);
    label.removeEventListener("dragstart", preventNativeDrag);
  };
}

// ---------- word / whole-pill drag (proof-editor.js beginWordDrag, single editor) ----------
interface DragPayload {
  pos: number;
  snapshot: PMNode;
  movedAttrs: any;
  left: any;
  x: number;
  y: number;
  whole?: boolean;
  onDrop?: () => void;
}
/** Drag a passage from the recordings panel into the script: same caret, ghost and auto-scroll as a pill drag. */
export function beginClipDrag(view: EditorView, attrs: any, x: number, y: number, onDrop?: () => void) {
  beginWordDrag(view, { pos: -1, snapshot: view.state.doc, movedAttrs: attrs, left: null, x, y, onDrop });
}
let cancelWordDrag = () => {};
function beginWordDrag(view: EditorView, payload: DragPayload) {
  cancelWordDrag();
  const overlay = document.createElement("div"),
    marker = document.createElement("div");
  overlay.style.cssText = "position:fixed;inset:0;z-index:100000;cursor:grabbing;touch-action:none";
  marker.className = "audioDropCaret";
  marker.style.cssText = "position:fixed;width:3px;pointer-events:none;display:none";
  overlay.append(marker);
  document.body.append(overlay);
  // pos < 0: a passage dragged in from the recordings panel 
  const external = payload.pos < 0;
  const originalPill = external ? null : (view.nodeDOM(payload.pos) as HTMLElement | null);
  let ghost = originalPill?.cloneNode(true) as HTMLElement | undefined;
  const originalOpacity = originalPill?.style.opacity || "";
  if (ghost && originalPill) {
    const r = originalPill.getBoundingClientRect(),
      computed = getComputedStyle(originalPill);
    ghost.querySelectorAll(".cutPanel,.edge,button").forEach((el) => el.remove());
    if (!payload.whole) ghost.textContent = payload.movedAttrs.text;
    ghost.className = "audioDragGhost";
    ghost.setAttribute("aria-hidden", "true");
    ghost.style.cssText = "position:fixed;pointer-events:none;user-select:none;opacity:.5;display:none;box-sizing:border-box;overflow:hidden;";
    Object.assign(ghost.style, {
      width: payload.whole ? r.width + "px" : "max-content",
      maxWidth: payload.whole ? "none" : "360px",
      maxHeight: Math.min(r.height, 400) + "px",
      background: computed.backgroundColor,
      color: computed.color,
      border: computed.border,
      borderRadius: computed.borderRadius,
      padding: computed.padding,
      font: computed.font,
    });
    overlay.append(ghost);
    if (!payload.whole) {
      ghost.style.display = "block";
      ghost.style.left = payload.x + 12 + "px";
      ghost.style.top = payload.y + 12 + "px";
    }
  }
  if (external) {
    ghost = document.createElement("div");
    ghost.className = "audioDragGhost external";
    ghost.setAttribute("aria-hidden", "true");
    ghost.textContent = payload.movedAttrs.text;
    ghost.style.cssText = "position:fixed;pointer-events:none;user-select:none;display:none";
    overlay.append(ghost);
  }
  const cursorStyle = document.createElement("style");
  cursorStyle.textContent = "html,body,body *{cursor:grabbing!important}";
  document.head.append(cursorStyle);
  const abort = new AbortController();
  let moved = false,
    target: number | null = null;
  const snapshot = view.state.doc;
  cancelWordDrag = () => {
    abort.abort();
    cursorStyle.remove();
    if (originalPill) originalPill.style.opacity = originalOpacity;
    overlay.remove();
    cancelWordDrag = () => {};
  };
  const scroller = view.dom.closest(".scroller") as HTMLElement | null;
  let autoScroll = 0;
  const move = (e: PointerEvent) => {
    if (!moved && Math.hypot(e.clientX - payload.x, e.clientY - payload.y) < 5) return;
    moved = true;
    target = null;
    marker.style.display = "none";
    if (ghost && external) {
      ghost.style.display = "block";
      const gr = ghost.getBoundingClientRect();
      ghost.style.left = Math.max(8, Math.min(e.clientX + 16, innerWidth - gr.width - 8)) + "px";
      ghost.style.top = Math.max(8, Math.min(e.clientY + 22, innerHeight - gr.height - 8)) + "px";
    } else if (ghost && originalPill) {
      originalPill.style.opacity = ".5";
      ghost.style.display = "block";
      ghost.style.left = e.clientX + 12 + "px";
      ghost.style.top = e.clientY + 12 + "px";
    }
    // gentle auto-scroll near the edges of the script
    if (scroller) {
      const sr = scroller.getBoundingClientRect();
      autoScroll = e.clientY < sr.top + 40 ? -12 : e.clientY > sr.bottom - 40 ? 12 : 0;
    }
    const surface = view.dom.getBoundingClientRect();
    if (e.clientX < surface.left - 40 || e.clientX > surface.right + 40 || e.clientY < surface.top - 20 || e.clientY > surface.bottom + 20) return;
    const hit = view.posAtCoords({
      left: Math.max(surface.left + 1, Math.min(surface.right - 1, e.clientX)),
      top: Math.max(surface.top + 1, Math.min(surface.bottom - 1, e.clientY)),
    });
    if (!hit) return;
    const pos = hit.pos;
    if (!view.state.doc.resolve(pos).parent.inlineContent) return;
    if (!external && (pos === payload.pos || pos === payload.pos + 1)) return;
    const c = view.coordsAtPos(pos);
    target = pos;
    marker.style.display = "block";
    marker.style.left = c.left + "px";
    marker.style.top = c.top + "px";
    marker.style.height = Math.max(18, c.bottom - c.top) + "px";
  };
  const scrollTimer = setInterval(() => autoScroll && scroller?.scrollBy(0, autoScroll), 16);
  abort.signal.addEventListener("abort", () => clearInterval(scrollTimer));
  overlay.addEventListener("pointermove", move, { signal: abort.signal });
  const release = (e: PointerEvent) => {
    move(e);
    const destination = target;
    cancelWordDrag();
    if (!moved || destination === null) return;
    if (view.state.doc !== payload.snapshot || view.state.doc !== snapshot) return;
    const tr = closeHistory(view.state.tr);
    if (external) stopPlayback();
    else if (payload.left) tr.setNodeMarkup(payload.pos, undefined, payload.left);
    else tr.delete(payload.pos, payload.pos + 1);
    const at = tr.mapping.map(destination);
    if (!tr.doc.resolve(at).parent.inlineContent) return;
    tr.insert(at, view.state.schema.nodes.clip.create(payload.movedAttrs));
    // the dropped pill is selected, so Space plays it right away
    if (external) tr.setSelection(NodeSelection.create(tr.doc, at));
    view.dispatch(tr);
    view.dispatch(closeHistory(view.state.tr));
    window.getSelection()?.removeAllRanges();
    view.focus();
    payload.onDrop?.();
  };
  overlay.addEventListener("pointerup", release, { signal: abort.signal });
  overlay.addEventListener("pointercancel", () => cancelWordDrag(), { signal: abort.signal });
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cancelWordDrag();
      }
    },
    { signal: abort.signal },
  );
}

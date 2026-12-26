// Where the table read is, and where it starts next. The places move along when the script is edited.
import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, Selection } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { $, scaleOf } from "../../util";
import { topInPage } from "../roles/margin";

interface Places {
  all: number[]; // one per step
  now: number; // the step that plays, or -1
  start: number | null; // the marked line, or null: the line of the cursor
}
const NONE: Places = { all: [], now: -1, start: null };
const key = new PluginKey<Places>("readingPlace");

export const ReadingPlace = Extension.create({
  name: "readingPlace",
  addProseMirrorPlugins() {
    return [
      new Plugin<Places>({
        key,
        state: {
          init: () => NONE,
          apply: (tr, places) => {
            // whoever moves the cursor writes, so the mark goes
            const { all, now, start }: Places = { ...places, ...(tr.selectionSet && { start: null }), ...tr.getMeta(key) };
            if (!tr.docChanged) return { all, now, start };
            return { all: all.map((pos) => tr.mapping.map(pos)), now, start: start === null ? null : tr.mapping.map(start) };
          },
        },
        view: (view) => new StartMark(view),
        props: {
          handleDOMEvents: {
            focus: (view) => {
              if (startOf(view) !== null) setStart(view, null);
              return false;
            },
          },
          decorations(state) {
            const { all, now } = key.getState(state)!;
            const line = now < 0 ? null : state.doc.nodeAt(all[now]);
            return line?.isTextblock
              ? DecorationSet.create(state.doc, [Decoration.node(all[now], all[now] + line.nodeSize, { class: "reading" })])
              : null;
          },
        },
      }),
    ];
  },
});

const change = (view: EditorView, places: Partial<Places>) => view.dispatch(view.state.tr.setMeta(key, places));

export const setPlaces = (view: EditorView, all: number[]) => change(view, { all, now: -1 });
export const clearPlaces = (view: EditorView) => change(view, { all: [], now: -1 });
export const placeOf = (view: EditorView, step: number) => key.getState(view.state)!.all[step] as number | undefined;
export const startOf = (view: EditorView) => key.getState(view.state)!.start;
export const setStart = (view: EditorView, start: number | null) => change(view, { start });

/** The line a place is in, or the next one. */
export function lineAt(doc: PMNode, pos: number) {
  const { $from } = Selection.near(doc.resolve(Math.min(pos, doc.content.size)));
  return $from.parent.isTextblock ? $from.before() : $from.pos;
}

const CLOSE = 24; // pixels of the page beside the text that belong to it: a click there puts the cursor into the line

/** Whether a place on the page is far enough beside the text to be the margin, where the table read is started. */
export function isInMargin(view: EditorView, x: number) {
  const { left, right } = view.dom.getBoundingClientRect();
  const close = CLOSE * scaleOf(view.dom);
  return x < left - close || x > right + close;
}

/** Puts an element into the margin beside a line, or hides it. */
export function putBeside(element: HTMLElement, view: EditorView, line: number | null) {
  element.hidden = line === null;
  if (line !== null) element.style.top = `${Math.round(topInPage(view, line))}px`;
}

/** The mark in the margin where Space starts. While it plays, the line itself is marked. */
class StartMark {
  private frame = 0;
  private resized = new ResizeObserver(() => this.update());

  constructor(private view: EditorView) {
    this.resized.observe(view.dom);
  }

  update() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      const { start, now } = key.getState(this.view.state)!;
      putBeside($("#readMark"), this.view, start === null || now >= 0 ? null : lineAt(this.view.state.doc, start));
    });
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.resized.disconnect();
  }
}

/** Marks the line of a step, brings it into view, and returns its element. */
export function goToPlace(view: EditorView, now: number) {
  change(view, { now });
  const element = view.nodeDOM(placeOf(view, now)!);
  if (!(element instanceof HTMLElement)) return null; // deleted in the meantime
  element.scrollIntoView({ block: "nearest", behavior: "smooth" });
  return element;
}

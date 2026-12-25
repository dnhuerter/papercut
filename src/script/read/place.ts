// Where the table read is. The places move along when the script is edited while it plays.
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

interface Places {
  all: number[]; // one per step
  now: number; // the step that plays, or -1
}
const NONE: Places = { all: [], now: -1 };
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
            const { all, now }: Places = { ...places, ...tr.getMeta(key) };
            return { all: tr.docChanged ? all.map((pos) => tr.mapping.map(pos)) : all, now };
          },
        },
        props: {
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
export const clearPlaces = (view: EditorView) => change(view, NONE);
export const placeOf = (view: EditorView, step: number) => key.getState(view.state)!.all[step];

/** Marks the line of a step, brings it into view, and returns its element. */
export function goToPlace(view: EditorView, now: number) {
  change(view, { now });
  const element = view.nodeDOM(placeOf(view, now));
  if (!(element instanceof HTMLElement)) return null; // deleted in the meantime
  element.scrollIntoView({ block: "nearest", behavior: "smooth" });
  return element;
}

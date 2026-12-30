// A role that the user set by hand. It belongs to the paragraph and is saved with the script.
import { Extension } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";
import type { Role } from "./label";

export const ROLES: Role[] = ["host", "quote", "cue"];

export const SpeakerRole = Extension.create({
  name: "speakerRole",
  addGlobalAttributes() {
    const role = {
      default: null,
      keepOnSplit: false,
      parseHTML: (el: HTMLElement) => ROLES.find((r) => r === el.dataset.role) ?? null,
      renderHTML: (a: Record<string, unknown>) => (a.role ? { "data-role": a.role } : {}),
    };
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          role,
          aiVoice: {
            default: null,
            keepOnSplit: false,
            parseHTML: (el: HTMLElement) => (["m22", "f01"].includes(el.dataset.voice ?? "") ? el.dataset.voice : null),
            renderHTML: (a: Record<string, unknown>) => (a.aiVoice ? { "data-voice": a.aiVoice } : {}),
          },
        },
      },
    ];
  },
});

/** Undo takes it back. */
export const setRole = (view: EditorView, pos: number, role: Role) =>
  view.dispatch(view.state.tr.setNodeAttribute(pos, "role", role).setNodeAttribute(pos, "aiVoice", null));

export function assignVoice(view: EditorView, voice: string) {
  const {
    doc,
    selection: { from, to },
    tr,
  } = view.state;
  doc.nodesBetween(from, to, (n, pos) => {
    if (!["paragraph", "heading"].includes(n.type.name) || !n.textContent.trim() || pos + 1 >= to) return;
    tr.setNodeAttribute(pos, "aiVoice", voice || null);
  });
  if (tr.docChanged) view.dispatch(tr);
}

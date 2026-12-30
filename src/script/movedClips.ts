// Clips point to a recording by its path. When its folder was moved, the service knows the recording
// again, and this brings the clips up to date, in every script.
import type { JSONContent } from "@tiptap/core";
import { api, health } from "../api";
import { save } from "../store";
import { toast } from "../ui";
import { active, editor, state } from "./session";

/** At the start, and when a folder is opened: the recordings may be in there now. */
export async function followMovedClips(folder?: string) {
  if (!health) return;
  const paths = [...new Set(state.scripts.flatMap((s) => (s.doc ? sources(s.doc) : [])))];
  if (!paths.length) return;
  const { moved } = await api.findMoved(paths, folder).catch(() => ({ moved: {} })); // clips keep showing their saved text
  const count = Object.keys(moved).length;
  if (!count) return;
  updateOpenScript(moved);
  for (const script of state.scripts) if (script !== active() && script.doc) updateNode(script.doc, moved);
  save(state);
  toast(count === 1 ? "Found a moved recording at its new place" : `Found ${count} moved recordings at their new place`);
}

type Moved = Record<string, string>;

const sources = (node: JSONContent): string[] => [
  ...(node.type === "clip" && node.attrs?.source ? [node.attrs.source] : []),
  ...(node.content || []).flatMap(sources),
];

function updateOpenScript(moved: Moved) {
  const { tr, doc } = editor.state;
  doc.descendants((node, pos) => {
    if (node.type.name === "clip" && moved[node.attrs.source]) tr.setNodeAttribute(pos, "source", moved[node.attrs.source]);
  });
  if (tr.docChanged) editor.view.dispatch(tr.setMeta("addToHistory", false));
}

function updateNode(node: JSONContent, moved: Moved) {
  if (node.type === "clip" && moved[node.attrs?.source]) node.attrs!.source = moved[node.attrs!.source];
  for (const child of node.content || []) updateNode(child, moved);
}

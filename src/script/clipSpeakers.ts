// Clips remember who speaks in them. After names were recognised or corrected, this brings
// the clips of that recording up to date, in every script.
import type { JSONContent } from "@tiptap/core";
import type { Word } from "../api";
import { parts } from "../audio";
import { save } from "../store";
import type { ClipAttrs } from "./clip";
import { active, editor, state } from "./session";

export function setClipSpeakers(source: string, words: Word[]) {
  const speakerOf = (clip: ClipAttrs) => onlySpeaker(clip, words);
  updateOpenScript(source, speakerOf);
  for (const script of state.scripts) if (script !== active() && script.doc) updateNode(script.doc, source, speakerOf);
  save(state);
}

/** The speaker of a clip, or null when several people speak in it. */
function onlySpeaker(clip: ClipAttrs, words: Word[]) {
  const spoken = words.filter(([, start, end]) => parts(clip).some((p) => end > p.start && start < p.end));
  const speakers = new Set(spoken.map((w) => w[3]));
  return speakers.size === 1 ? [...speakers][0] : null;
}

type SpeakerOf = (clip: ClipAttrs) => string | null;

function updateOpenScript(source: string, speakerOf: SpeakerOf) {
  const { tr, doc } = editor.state;
  doc.descendants((node, pos) => {
    if (node.type.name !== "clip" || node.attrs.source !== source) return;
    const speaker = speakerOf(node.attrs as ClipAttrs);
    if (speaker !== node.attrs.speaker) tr.setNodeAttribute(pos, "speaker", speaker);
  });
  if (tr.docChanged) editor.view.dispatch(tr.setMeta("addToHistory", false));
}

function updateNode(node: JSONContent, source: string, speakerOf: SpeakerOf) {
  if (node.type === "clip" && node.attrs?.source === source) node.attrs!.speaker = speakerOf(node.attrs as ClipAttrs);
  for (const child of node.content || []) updateNode(child, source, speakerOf);
}

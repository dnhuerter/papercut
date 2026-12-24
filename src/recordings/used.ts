// Which passages of a recording are already in a script.
import { active, editor, state } from "../script/session";

interface DocNode {
  type?: string;
  attrs?: { source?: string; start: number; end: number };
  content?: DocNode[];
}

/** Time ranges of a recording that clips in any script use. */
export function usedRanges(path: string): [number, number][] {
  const ranges: [number, number][] = [];
  const walk = (node: DocNode | null) => {
    if (node?.type === "clip" && node.attrs?.source === path) ranges.push([node.attrs.start, node.attrs.end]);
    node?.content?.forEach(walk);
  };
  for (const s of state.scripts) walk((s === active() ? editor.getJSON() : s.doc) as DocNode | null);
  return ranges;
}

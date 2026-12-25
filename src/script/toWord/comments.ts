// Comments: where each one starts and ends in the text, and the list of what they say.
import type { Comment } from "../../store";
import { el, type Node, text, val, walk } from "./xml";

const idsOf = (node: Node): string[] => (node.marks ?? []).filter((m) => m.type === "comment").map((m) => m.attrs!.id);

export class Comments {
  private open = new Map<string, number>(); // pieces of text that are still to come, for every comment
  private started = new Set<string>();
  readonly used: Comment[];

  constructor(doc: Node, comments: Comment[]) {
    for (const node of walk(doc)) for (const id of idsOf(node)) this.open.set(id, (this.open.get(id) ?? 0) + 1);
    this.used = comments.filter((c) => c.body && this.open.has(c.id));
  }

  /** Puts the marks of the comments around a piece of text. A comment goes from its first piece to its last. */
  around(node: Node, xml: string) {
    let [before, after] = ["", ""];
    for (const key of idsOf(node)) {
      const id = this.used.findIndex((c) => c.id === key);
      if (id < 0) continue;
      if (!this.started.has(key)) before += el("commentRangeStart", { id });
      this.started.add(key);
      const left = this.open.get(key)! - 1;
      this.open.set(key, left);
      if (!left)
        after += el("commentRangeEnd", { id }) + el("r", {}, el("rPr", {}, val("rStyle", "CommentReference")), el("commentReference", { id }));
    }
    return before + xml + after;
  }

  get xml() {
    return this.used
      .map(({ body, created }, id) => {
        const lines = body.split("\n");
        const paragraphs = lines.map((line, i) => {
          const last = i === lines.length - 1 ? { "w14:paraId": paragraphId(id) } : {}; // stands for the comment in `states`
          return el("p", last, el("pPr", {}, val("pStyle", "CommentText")), el("r", {}, `<w:t xml:space="preserve">${text(line)}</w:t>`));
        });
        return el("comment", { id, author: "Papercut", initials: "P", date: `${new Date(created).toISOString().slice(0, 19)}Z` }, ...paragraphs);
      })
      .join("");
  }

  /** Which ones are resolved. */
  get states() {
    return this.used.map((c, id) => `<w15:commentEx w15:paraId="${paragraphId(id)}" w15:done="${c.resolved ? 1 : 0}"/>`).join("");
  }
}

const paragraphId = (id: number) => (id + 1).toString(16).toUpperCase().padStart(8, "0");

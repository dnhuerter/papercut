// Shows beside every line who speaks. A click corrects it. The labels are not in the text but on a layer
// of their own, so they are never in the way of the cursor.
import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { $, esc, scaleOf } from "../../util";
import { ROLES, setRole } from "./correct";
import { foundIn, onFound } from "./found";
import type { Guess } from "./guess";
import type { Role } from "./label";
import { readLines, type ScriptLine } from "./lines";
import { recognise } from "./recognise";

const NAMES: Record<Role, string> = { host: "Host", quote: "Quote", cue: "Not spoken" };

export const RoleMargin = Extension.create({
  name: "roleMargin",
  addProseMirrorPlugins() {
    return [new Plugin({ view: (view) => new Margin(view) })];
  },
});

type Shown = ScriptLine & { guess: Guess };

class Margin {
  private layer = $("#roles");
  private frame = 0;
  private resized = new ResizeObserver(() => this.schedule());
  private read: { doc: PMNode; lines: Shown[] } | null = null;

  constructor(private view: EditorView) {
    this.resized.observe(view.dom);
    onFound(() => {
      this.read = null;
      this.schedule();
    });
    this.layer.addEventListener("mousedown", (e) => e.preventDefault()); // the cursor stays in the text
    this.layer.addEventListener("click", this.onClick);
  }

  update() {
    this.schedule();
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.resized.disconnect();
    this.layer.removeEventListener("click", this.onClick);
  }

  private schedule() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.draw());
  }

  private draw() {
    const lines = this.lines();
    const page = $("#page");
    const [top, scale] = [page.getBoundingClientRect().top, scaleOf(page)];
    const html = lines.map((line, i) => label(line, lines[i - 1], (topOf(this.view, line.pos) - top) / scale)).join("");
    if (this.layer.innerHTML !== html) this.layer.innerHTML = html;
    $("#rolesOpen").textContent = String(lines.filter((l) => !l.guess.sure).length || "");
  }

  /** Recognised once per version of the script. */
  private lines() {
    const { doc } = this.view.state;
    if (this.read?.doc !== doc) {
      const lines = readLines(doc).map((line) => ({ ...line, found: foundIn(line.text) }));
      const guesses = recognise(lines);
      this.read = { doc, lines: lines.flatMap((line, i) => (guesses[i] && line.text ? { ...line, guess: guesses[i] } : [])) };
    }
    return this.read!.lines;
  }

  private onClick = (e: MouseEvent) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>("[data-set]");
    if (button) setRole(this.view, Number(button.closest<HTMLElement>("[data-pos]")!.dataset.pos), button.dataset.set as Role);
  };
}

const topOf = (view: EditorView, pos: number) => view.coordsAtPos(pos + 1).top;

/** Sure: one name, a click takes the next role. A guess: a click on it confirms it, one on the other role corrects it. */
function label({ pos, guess }: Shown, before: Shown | undefined, top: number) {
  const { role, sure, why } = guess;
  const next = ROLES[(ROLES.indexOf(role) + 1) % ROLES.length];
  const again = before?.guess.role === role && before.guess.sure === sure;
  const kind = `role ${role}${sure ? "" : " guess"}${again || (sure && role === "cue") ? " quiet" : ""}`;
  const buttons = sure
    ? button(next, NAMES[role], `${why}. Click for “${NAMES[next]}”`)
    : button(role, `${NAMES[role]}?`, `${why}. Click if this is right`) +
      button(role === "host" ? "quote" : "host", NAMES[role === "host" ? "quote" : "host"], "Click if this is right");
  return `<div class="${kind}" data-pos="${pos}" style="top:${Math.round(top)}px">${buttons}</div>`;
}

const button = (set: Role, name: string, title: string) => `<button data-set="${set}" title="${esc(title)}">${name}</button>`;

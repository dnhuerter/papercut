// Shows beside every line who speaks. A click corrects it. The labels are not in the text but on a layer
// of their own, so they are never in the way of the cursor.
import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { $, esc, scaleOf } from "../../util";
import { VOICES } from "../read/voices";
import { ROLES, setRole } from "./correct";
import { onFound } from "./found";
import type { Guess } from "./guess";
import { forgetGuesses, type GuessedLine, guessedLines } from "./guessed";
import type { Role } from "./label";

const NAMES: Record<Role, string> = { host: "Host", quote: "Quote", cue: "Not spoken" };

export const RoleMargin = Extension.create({
  name: "roleMargin",
  addProseMirrorPlugins() {
    return [new Plugin({ view: (view) => new Margin(view) })];
  },
});

const LABEL_HEIGHT = 16;

type Shown = GuessedLine & { guess: Guess };

class Margin {
  private layer = $("#roles");
  private frame = 0;
  private resized = new ResizeObserver(() => this.schedule());

  constructor(private view: EditorView) {
    this.resized.observe(view.dom);
    onFound(() => {
      forgetGuesses();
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
    const place = placer();
    const html = lines.map((line, i) => label(line, lines[i - 1], place(topInPage(this.view, line.pos)))).join("");
    if (this.layer.innerHTML !== html) this.layer.innerHTML = html;
  }

  private lines() {
    return guessedLines(this.view.state.doc).filter((line): line is Shown => !!line.guess && !!line.text);
  }

  private onClick = (e: MouseEvent) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>("[data-set]");
    if (button) setRole(this.view, Number(button.closest<HTMLElement>("[data-pos]")!.dataset.pos), button.dataset.set as Role);
  };
}

/** Cells of a table stand side by side, but there is one margin: a label goes below the ones that are there already. */
function placer() {
  const taken: number[] = [];
  return (wanted: number) => {
    let top = wanted;
    for (const other of taken.sort((a, b) => a - b)) if (Math.abs(other - top) < LABEL_HEIGHT) top = other + LABEL_HEIGHT;
    taken.push(top);
    return top;
  };
}

/** How far down on the page a line starts, in the page's own pixels. */
export function topInPage(view: EditorView, line: number) {
  const page = $("#page");
  return (view.coordsAtPos(line + 1).top - page.getBoundingClientRect().top) / scaleOf(page);
}

/** Sure: one name, a click takes the next role. A guess: a click on it confirms it, one on the other role corrects it. */
function label({ pos, guess, aiVoice }: Shown, before: Shown | undefined, top: number) {
  const { role, sure, why } = guess;
  const next = ROLES[(ROLES.indexOf(role) + 1) % ROLES.length];
  const voice = aiVoice && Object.hasOwn(VOICES, aiVoice) ? VOICES[aiVoice as keyof typeof VOICES] : null;
  const again = !voice && !before?.aiVoice && before?.guess.role === role && before.guess.sure === sure;
  const kind = `role ${role}${sure ? "" : " guess"}${again || (sure && role === "cue") ? " quiet" : ""}`;
  const buttons = sure
    ? button(next, voice ?? NAMES[role], `${why}. Click for “${NAMES[next]}”`)
    : button(role, `${NAMES[role]}?`, `${why}. Click if this is right`) +
      button(role === "host" ? "quote" : "host", NAMES[role === "host" ? "quote" : "host"], "Click if this is right");
  return `<div class="${kind}" data-pos="${pos}" style="top:${Math.round(top)}px">${buttons}</div>`;
}

const button = (set: Role, name: string, title: string) => `<button data-set="${set}" title="${esc(title)}">${name}</button>`;

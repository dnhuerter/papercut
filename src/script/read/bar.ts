// The controls of the table read, in the middle below the page: one button for play and stop, and a menu with
// the two voices. What is heard is only told to screen readers.
import { health } from "../../api";
import { onOutput, stopSound } from "../../audio/output";
import { isPlaying } from "../../audio/playback";
import { icon } from "../../icons";
import { save } from "../../store";
import { closeMenus, toast, toggleMenu } from "../../ui";
import { $, message } from "../../util";
import { assignVoice } from "../roles/correct";
import { active, editor, state } from "../session";
import type { Step } from "./plan";
import { currentPlan, forgetReading, startReading, stopReading, voice } from "./read";
import { initStart } from "./start";

export function initReading() {
  $("#readPlay").addEventListener("mousedown", (e) => e.preventDefault());
  $("#readPlay").addEventListener("click", toggle);
  $("#readMark").addEventListener("click", play);
  $("#readMore").addEventListener("click", openMenu);
  $("#readMenu").addEventListener("click", (e) => {
    const name = (e.target as HTMLElement).closest<HTMLElement>("[data-voice-id]")?.dataset.voiceId;
    if (!name) return;
    closeMenus();
    if (editor.state.selection.empty) {
      state.voice = { ...voice(), name };
      save(state);
    } else {
      assignVoice(editor.view, name);
      editor.commands.focus();
    }
    stopReading();
  });
  onOutput(showButton);
  showButton();
  initStart(toggle);
}

const toggle = () => (isPlaying() ? stopSound() : play());

function play() {
  if (!health) return toast("Start the Papercut service to hear the script");
  const callbacks = { onStep: showStep, onStop: () => showState("Stopped"), onError: (e: unknown) => toast(message(e)) };
  if (startReading(callbacks)) return showState("Getting ready …");
  showState("");
  toast(currentPlan().steps.length ? "End of script" : "No host lines or clips. Mark a paragraph as host or use MOD:");
}

function showStep(step: Step) {
  showState("clip" in step ? `Clip · ${step.clip.speaker || step.clip.name}` : "AI voice");
}

function showState(text: string) {
  $("#readNow").textContent = text;
}

/** Stop for whatever sounds in the script, also a single clip. */
function showButton() {
  $("#readPlay").innerHTML = icon(isPlaying() ? "stop" : "play", 20);
  $("#readPlay").setAttribute("aria-label", isPlaying() ? "Stop" : "Play");
  $("#readHint").innerHTML = icon(isPlaying() ? "stop" : "play", 14);
}

function openMenu() {
  const { selection, doc } = editor.state;
  const values = new Set<string>();
  if (selection.empty) values.add(voice().name);
  else
    doc.nodesBetween(selection.from, selection.to, (node, pos) => {
      if (node.isTextblock && node.textContent.trim() && pos + 1 < selection.to) values.add(node.attrs.aiVoice ?? "");
    });
  const menu = $("#readMenu");
  for (const button of menu.querySelectorAll<HTMLButtonElement>("button"))
    button.setAttribute("aria-pressed", String(values.size === 1 && values.has(button.dataset.voiceId!)));
  toggleMenu(menu, $("#readMore"));
}

/** Another script is open. */
export function resetReading() {
  forgetReading();
  showState("");
  $("#readBar").hidden = !active();
}

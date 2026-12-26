// The controls of the table read, in the middle below the page: one button for play and stop, and a menu with
// the voice, how it says names, and what is left out. What is heard is only told to screen readers.
import { health } from "../../api";
import { onOutput, stopSound } from "../../audio/output";
import { isPlaying } from "../../audio/playback";
import { icon } from "../../icons";
import { save } from "../../store";
import { closeMenus, toast, toggleMenu } from "../../ui";
import { $, message } from "../../util";
import { active, editor, state } from "../session";
import type { Step } from "./plan";
import { currentPlan, forgetReading, startReading, stopReading, voice } from "./read";
import { initStart } from "./start";

export function initReading() {
  $("#readPlay").addEventListener("click", toggle);
  $("#readMark").addEventListener("click", play);
  $("#readMore").addEventListener("click", openMenu);
  $("#readLeft").addEventListener("click", showNextLeftOut);
  $("#readVoice").addEventListener("change", (e) => remember({ name: (e.target as HTMLSelectElement).value }));
  $("#readWords").addEventListener("input", (e) => remember({ say: (e.target as HTMLTextAreaElement).value }));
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
  toast("No line is marked as host yet. Put “MOD:” in front of the host lines, or confirm the guesses in the margin.");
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
  $<HTMLSelectElement>("#readVoice").value = voice().name;
  $<HTMLTextAreaElement>("#readWords").value = voice().say;
  toggleMenu($("#readMenu"), $("#readMore"));
  refreshReading();
}

function remember(change: { name?: string; say?: string }) {
  state.voice = { ...voice(), ...change };
  save(state);
  stopReading(); // the next play uses it
}

/** After an edit: what the table read leaves out. */
export function refreshReading() {
  if ($("#readMenu").hidden) return;
  const { guesses, quotes } = currentPlan();
  const left = [count(guesses.length, "guess", "guesses"), count(quotes.length, "quote without a clip", "quotes without a clip")];
  $("#readLeft").textContent = left.filter(Boolean).join(", ");
  $("#readLeft").hidden = !guesses.length && !quotes.length;
}

const count = (n: number, one: string, more: string) => (n ? `${n} ${n === 1 ? one : more}` : "");

/** Puts the cursor into the next line that is left out, guesses first. */
function showNextLeftOut() {
  const { guesses, quotes } = currentPlan();
  const places = guesses.length ? guesses : quotes;
  const next = places.find((pos) => pos >= editor.state.selection.from) ?? places[0];
  if (next === undefined) return;
  closeMenus();
  editor
    .chain()
    .focus()
    .setTextSelection(next + 1)
    .scrollIntoView()
    .run();
}

/** Another script is open. */
export function resetReading() {
  forgetReading();
  showState("");
  $("#readBar").hidden = !active();
  refreshReading();
}

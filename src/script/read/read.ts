// The table read: plays the script in order, the host lines with an AI voice and the clips as they are.
import { api } from "../../api";
import { audioContext, stopSound } from "../../audio/output";
import { playAll } from "../../audio/playback";
import type { AudioWindow } from "../../audio/window";
import { pauseRecording } from "../../recordings/panel";
import { parts } from "../clip/model";
import { clearHighlight, highlight } from "../clip/playback";
import { editor, state } from "../session";
import { plannedLines } from "./lines";
import { clearPlaces, goToPlace, placeOf, setPlaces } from "./place";
import { planRead, type Step, stepFrom } from "./plan";

export const voice = () => ({ name: "m22", say: "", ...state.voice });

interface Callbacks {
  onStep: (step: Step) => void;
  onStop: () => void;
  onError: (e: unknown) => void;
}

let playing = false;
let stopped: { at: number; cursor: number } | null = null; // where to go on, as long as the cursor stays

export const isReading = () => playing;
export const currentPlan = () => planRead(plannedLines(editor.state.doc), voice().say);

/** Goes on where it was stopped, or starts at the line of the cursor. False when there is nothing to play. */
export function startReading({ onStep, onStop, onError }: Callbacks) {
  const { steps } = currentPlan();
  if (!steps.length) return false;
  const queue = steps.slice(stepFrom(steps, startLine()));
  let now = -1;
  let element: HTMLElement | null = null;
  pauseRecording();
  playAll(
    queue.map((step) => ("clip" in step ? { source: step.clip.source, parts: parts(step.clip) } : { speak: () => speak(step.text) })),
    {
      onProgress: (time, item) => {
        if (item !== now) {
          now = item;
          clearHighlight();
          element = goToPlace(editor.view, item);
          onStep(queue[item]);
        }
        if (element && "clip" in queue[item]) highlight(element, time);
      },
      onStop: () => {
        playing = false;
        stopped = now >= 0 && now < queue.length - 1 ? { at: placeOf(editor.view, now), cursor: editor.state.selection.from } : null;
        clearHighlight();
        clearPlaces(editor.view);
        onStop();
      },
      onError,
    },
  );
  playing = true;
  setPlaces(
    editor.view,
    queue.map((step) => step.pos),
  );
  return true;
}

export function stopReading() {
  if (playing) stopSound();
}

/** Another script is open. */
export function forgetReading() {
  stopReading();
  stopped = null;
}

function startLine() {
  const { selection, doc } = editor.state;
  const at = stopped?.cursor === selection.from ? stopped.at : selection.from;
  const place = doc.resolve(Math.min(at, doc.content.size));
  return place.parent.isTextblock ? place.before() : place.pos;
}

async function speak(text: string): Promise<AudioWindow> {
  const { key } = await api.speak(text, voice().name);
  const sound = await fetch(api.spokenUrl(key));
  if (!sound.ok) throw Error("The AI voice's line is missing");
  return { buffer: await audioContext().decodeAudioData(await sound.arrayBuffer()), offset: 0 };
}

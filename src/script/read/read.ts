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
import { clearPlaces, goToPlace, lineAt, placeOf, setPlaces, setStart, startOf } from "./place";
import { planRead, type Step, stepFrom } from "./plan";

export const voice = () => ({ name: "m22", say: "", ...state.voice });

interface Callbacks {
  onStep: (step: Step) => void;
  onStop: () => void;
  onError: (e: unknown) => void;
}

let playing = false;

export const isReading = () => playing;
export const currentPlan = () => planRead(plannedLines(editor.state.doc), voice().say);

/** Starts at the marked line, where it also stopped, or else at the line of the cursor. False when there is nothing to play. */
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
        if (now >= 0 && now < queue.length - 1) setStart(editor.view, placeOf(editor.view, now) ?? null);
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
  setStart(editor.view, null);
}

const startLine = () => lineAt(editor.state.doc, startOf(editor.view) ?? editor.state.selection.from);

async function speak(text: string): Promise<AudioWindow> {
  const { key } = await api.speak(text, voice().name);
  const sound = await fetch(api.spokenUrl(key));
  if (!sound.ok) throw Error("The AI voice's line is missing");
  return { buffer: await audioContext().decodeAudioData(await sound.arrayBuffer()), offset: 0 };
}

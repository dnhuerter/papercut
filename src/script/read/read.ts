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
import { clearPlaces, goToPlace, placeOf, setPlaces, setStart, startOf } from "./place";
import { planRead, type SpokenStep, type Step, usualLanguage } from "./plan";

export const voice = () => ({ name: "m22", say: "", ...state.voice });

interface Callbacks {
  onStep: (step: Step) => void;
  onStop: () => void;
  onError: (e: unknown) => void;
}

let playing = false;

export const currentPlan = () => planRead(plannedLines(editor.state.doc), voice().say);

/** Starts at the marked line, where it also stopped, or else at the line of the cursor. False when there is nothing to play. */
export function startReading({ onStep, onStop, onError }: Callbacks) {
  const pill = document.activeElement?.closest<HTMLElement>(".audioPill");
  const mark = startOf(editor.view);
  const from = pill ? editor.view.posAtDOM(pill, 0, -1) : (mark ?? editor.state.selection.from);
  const usual = usualLanguage(plannedLines(editor.state.doc)); // of the whole script, also when only its last line is read
  const { steps: queue } = planRead(plannedLines(editor.state.doc, from), voice().say, usual);
  if (!queue.length) return false;
  const seek = Number(pill?.dataset.seekStart ?? 0);
  let now = -1;
  let element: HTMLElement | null = null;
  pauseRecording();
  playAll(
    queue.map((step, i) =>
      "clip" in step
        ? {
            source: step.clip.source,
            parts:
              i === 0 && seek
                ? parts(step.clip)
                    .filter((p) => p.end > seek)
                    .map((p) => ({ ...p, start: Math.max(p.start, seek) }))
                : parts(step.clip),
          }
        : { speak: () => speak(step) },
    ),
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
        if (mark !== null && startOf(editor.view) !== null && now >= 0 && now < queue.length - 1)
          setStart(editor.view, placeOf(editor.view, now) ?? null);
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

async function speak({ text, language, aiVoice = voice().name }: SpokenStep): Promise<AudioWindow> {
  const { key } = await api.speak(text, aiVoice, language);
  const sound = await fetch(api.spokenUrl(key));
  if (!sound.ok) throw Error("The AI voice's line is missing");
  return { buffer: await audioContext().decodeAudioData(await sound.arrayBuffer()), offset: 0 };
}

// The one audio output for clips. Whatever wants to sound claims it, and that stops what sounded before.

export interface Sound {
  stop(): void;
}

const REST = 3000; // of silence, so that a quick stop and play does not wait

let context: AudioContext | null = null;
let sounding: Sound | null = null;
let changed = () => {};
let resting = 0;

/** Suspended while nothing sounds. Whoever plays calls resume() first. */
export function audioContext() {
  if (!context) {
    context = new AudioContext();
    restSoon();
  }
  return context;
}

/** macOS takes the sound from an app that is silent in the background, and a context that kept running plays into the void after that. */
function restSoon() {
  clearTimeout(resting);
  resting = window.setTimeout(() => {
    if (!sounding) void context?.suspend();
  }, REST);
}

/** Called whenever something starts or stops to sound. */
export const onOutput = (callback: () => void) => (changed = callback);

export function claimOutput(sound: Sound) {
  stopSound();
  sounding = sound;
  changed();
}

export const hasOutput = (sound: Sound) => sounding === sound;

export function stopSound() {
  const sound = sounding;
  sounding = null; // first, so that a sound that stops itself does not come back here
  sound?.stop();
  if (context) restSoon();
  changed();
}

// The one audio output for clips. Whatever wants to sound claims it, and that stops what sounded before.

export interface Sound {
  stop(): void;
}

let context: AudioContext | null = null;
export const audioContext = () => (context ||= new AudioContext());

let sounding: Sound | null = null;
let changed = () => {};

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
  changed();
}

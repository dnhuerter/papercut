// Fast or accurate: the switch for the Whisper model of the next transcriptions.
import { api, health, type Speed } from "../api";
import { toast } from "../ui";
import { esc, message } from "../util";

const NAMES = { fast: "Fast", accurate: "Accurate" };

const meaning = ({ model, gpu }: { model: string; gpu: boolean }) => `Whisper ${model} on the ${gpu ? "graphics chip" : "processor"}`;

/** Empty when both come down to the same model on this computer. */
export function speedSwitch() {
  const { fast, accurate } = health?.speed?.models ?? {};
  if (!fast || !accurate || meaning(fast) === meaning(accurate)) return "";
  const button = (speed: Speed["chosen"], title: string) =>
    `<button class="pill small" data-speed="${speed}" title="${esc(title)}, for the next transcriptions">${NAMES[speed]}</button>`;
  return `<div class="speed" role="group" aria-label="Transcription">${button("fast", meaning(fast))}${button("accurate", meaning(accurate))}</div>`;
}

export function wireSpeed() {
  document.querySelectorAll<HTMLElement>("[data-speed]").forEach((button) => {
    button.onclick = async () => {
      try {
        health!.speed = await api.chooseSpeed(button.dataset.speed as Speed["chosen"]);
        showChosen();
      } catch (e) {
        toast(message(e));
      }
    };
  });
  showChosen();
}

function showChosen() {
  document.querySelectorAll<HTMLElement>("[data-speed]").forEach((button) => {
    const chosen = button.dataset.speed === health?.speed?.chosen;
    button.classList.toggle("on", chosen);
    button.setAttribute("aria-pressed", String(chosen));
  });
}

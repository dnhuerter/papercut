// The start screen: it shows while no script is open. A click on the name of the app leads to it, a line on it leads back.
import { $ } from "../util";
import { active, openScript, state } from "./session";

let last: string | null = null; // the script that was open before

const lastScript = () => state.scripts.find((s) => s.id === last) || state.scripts[0];

export function initStart() {
  $("#toStart").addEventListener("click", () => openScript(null));
  $("#startBack").addEventListener("click", () => openScript(lastScript().id));
  for (const id of ["#startScript", "#startOpen"]) $(id).addEventListener("click", () => $("#emptyImport").click());
  $("#startRecordings").addEventListener("click", () => $("#addRecBtn").click());
}

/** Offers the way back, once there is a script to go back to. */
export function refreshStart() {
  last = active()?.id ?? last;
  const script = lastScript();
  $("#startNote").hidden = !!script;
  $("#startBack").hidden = !script;
  if (script) $("#startBack").textContent = `← Back to “${script.title}”`;
}

// The start screen: it shows while no script is open. A click on the name of the app leads back to it.
import { $ } from "../util";
import { openScript } from "./session";

export function initStart() {
  $("#toStart").addEventListener("click", () => openScript(null));
  for (const id of ["#startScript", "#startOpen"]) $(id).addEventListener("click", () => $("#emptyImport").click());
  $("#startRecordings").addEventListener("click", () => $("#addRecBtn").click());
}

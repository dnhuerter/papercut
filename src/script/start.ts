// The start screen: it shows while no script is open. A click on the name of the app leads to it.
// Every way on is there once: import a script, choose recordings, or go into the empty app with a blank page.
import { applyLayout } from "../layout";
import type { Script } from "../store";
import { $ } from "../util";
import { newScript, openScript, state, UNTITLED } from "./session";

export function initStart() {
  $("#toStart").addEventListener("click", () => openScript(null));
  $("#startScript").addEventListener("click", () => $("#emptyImport").click());
  $("#startRecordings").addEventListener("click", () => $("#addRecBtn").click());
  $("#emptyNew").addEventListener("click", enterApp);
}

/** A blank page with the list of scripts beside it, to write, drop a file or open another script. */
function enterApp() {
  state.sidebar = true;
  applyLayout();
  const blank = state.scripts.find(isBlank); // left from the last time, so that they do not pile up
  if (blank) openScript(blank.id);
  else newScript();
}

const isBlank = ({ title, doc, comments, running }: Script) =>
  title === UNTITLED && !comments.length && !running && (doc?.content ?? []).every((n) => n.type === "paragraph" && !n.content);

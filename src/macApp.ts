// What the Mac app (mac/) asks the page before it quits. In a browser nobody calls it.
import { api } from "./api";
import { state } from "./script/session";
import { saveNow } from "./store";

/** Saves the scripts; tells whether that worked and whether the service is still working on something. */
async function leave() {
  const saved = await saveNow(state);
  const busy = await api.health().then(
    (h) => !!h.busy,
    () => false,
  );
  return { saved, busy };
}

export function initMacApp() {
  Object.assign(window, { scripttopod: { leave } });
}

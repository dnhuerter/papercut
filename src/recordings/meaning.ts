// Search by meaning: first the service reads the transcripts that are new to it, then it answers.
import { api } from "../api";

const POLL = 500;

/** Searches one folder. The transcripts are read once, however many questions follow.
 *  `onStep` tells what is happening meanwhile. */
export function meaningSearch(folder: string, onStep: (step: string) => void) {
  let ready: Promise<void> | null = null;
  const prepare = async () => {
    const { job } = await api.prepareMeaning(folder);
    if (job) await finished(job, onStep);
  };
  return async (query: string) => {
    ready ??= prepare();
    try {
      await ready;
    } catch (e) {
      ready = null; // the next question tries again
      throw e;
    }
    return api.searchMeaning(folder, query);
  };
}

async function finished(job: string, onStep: (step: string) => void) {
  for (;;) {
    const { state, step, error } = await api.job(job);
    if (state === "done") return;
    if (state !== "running") throw new Error(error || "Reading the transcripts was interrupted");
    onStep(step || "Reading the transcripts");
    await new Promise((resolve) => setTimeout(resolve, POLL));
  }
}

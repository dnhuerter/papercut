// Search by meaning: first the service reads the transcripts that are new to it, then it answers.
import { api } from "../api";

const POLL = 500;

/** `onStep` tells what is happening while transcripts are read for the first time. */
export async function findByMeaning(folder: string, query: string, onStep: (step: string) => void) {
  const { job } = await api.prepareMeaning(folder);
  if (job) await finished(job, onStep);
  return api.searchMeaning(folder, query);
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

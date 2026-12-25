// App state. With the local service running, scripts are saved to data/state.json
// (hourly backups in data/backups). Without it, the browser keeps them.

import type { JSONContent } from "@tiptap/core";
import type { Running } from "./script/pages/running";

export interface Comment {
  id: string;
  body: string;
  quote: string;
  created: number;
  resolved?: boolean;
}

export interface Script {
  id: string;
  title: string;
  folderId: string | null;
  doc: JSONContent | null;
  comments: Comment[];
  running?: Running; // header and footer of the pages
  updated: number;
}

export interface Folder {
  id: string;
  name: string;
  open: boolean;
}

export interface SourcesView {
  open: boolean;
  full: boolean;
  width: number;
  folder: string | null;
  recording: string | null;
  projects?: string[];
}

export interface State {
  scripts: Script[];
  folders: Folder[];
  activeId: string | null;
  sidebar: boolean;
  formatbar?: boolean;
  theme?: "light" | "dark"; // the look; dark unless "light"
  roles?: boolean; // who speaks, in the margin; shown unless false
  voice?: { name: string; say: string }; // the AI voice, and how it says some words, one "word = spoken" per line
  sources?: SourcesView;
}

// Papercut was called ScriptToPod before. The key keeps the old name, so that saved scripts are still found.
const KEY = "scripttopod.state.v1";

export function normalize(saved: unknown): State | null {
  const s = saved as Partial<State> | null;
  if (!Array.isArray(s?.scripts)) return null;
  return { sidebar: true, folders: [], activeId: null, ...s, scripts: s.scripts };
}

export function load(): State {
  try {
    const s = normalize(JSON.parse(localStorage.getItem(KEY) || ""));
    if (s) return s;
  } catch {}
  return { scripts: [], folders: [], activeId: null, sidebar: true };
}

let remote: ((s: State) => Promise<unknown>) | null = null;
let onStatus: (msg: string) => void = () => {};
export function useRemote(fn: (s: State) => Promise<unknown>, status: (msg: string) => void) {
  remote = fn;
  onStatus = status;
}

let timer: number | undefined;
let remoteTimer: number | undefined;
export function save(state: State, now = false) {
  clearTimeout(timer);
  const write = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.error("Save failed", e);
    }
    if (remote) {
      clearTimeout(remoteTimer);
      const push = () =>
        remote!(state)
          .then(() => onStatus("Saved"))
          .catch(() => onStatus("Not saved · service offline"));
      if (now) push();
      else remoteTimer = window.setTimeout(push, 500);
    }
  };
  if (now) write();
  else timer = window.setTimeout(write, 250);
}

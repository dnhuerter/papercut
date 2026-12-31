// What goes into the recognition and what comes out. Every guess says why, so a wrong one can be traced to its rule.
import type { Label, Role } from "./label";

export interface Line {
  text: string;
  look: string; // what sets it apart, for example "bold #1f4e79 right"; empty for normal text
  title: boolean;
  struck: boolean; // crossed out completely
  linked: boolean; // starts with a link
  manual: Role | null; // corrected by the user
  wholeClip?: boolean; // only all of the recording behind a link, until the words of the quote are written
  found?: Found | null; // the same words in a recording
}
export interface Found {
  name: string; // of the recording
  start: number;
  speaker: string | null;
}
export interface Guess {
  role: Role;
  sure: boolean;
  why: string;
}
export type Speaker = "host" | "quote";
/** A line with its label read. */
export interface Read extends Line {
  label: Label | null;
}

export const STRONG = 2; // points of style that count for a line

export const sure = (role: Role, why: string): Guess => ({ role, sure: true, why });
export const maybe = (role: Role, why: string): Guess => ({ role, sure: false, why });

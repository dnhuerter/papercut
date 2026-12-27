// The transcript text. Hours of speech are too much for the page at once, so paragraphs are
// grouped into chunks that are filled only near the visible part.
import { speakerColor, speakerLabel } from "../speakers";
import { $, esc, hms } from "../util";
import { audio, open, wordAt } from "./context";
import { drawOverview } from "./overview";
import type { Paragraph } from "./paragraphs";
import { usedRanges } from "./used";

const CHUNK = 24; // paragraphs per chunk
const PARAGRAPH_HEIGHT = 46; // for the estimated height of a chunk until it is filled
const WORD_HEIGHT = 5.6;

let observer: IntersectionObserver | null = null;

export function renderTranscript() {
  const box = $("#transcript");
  const { paragraphs } = open!;
  observer?.disconnect();
  let html = "";
  for (let c = 0; c * CHUNK < paragraphs.length; c++) {
    const group = paragraphs.slice(c * CHUNK, (c + 1) * CHUNK);
    const words = group.at(-1)!.last - group[0].first + 1;
    html += `<div class="chunk" data-c="${c}" style="min-height:${Math.round(group.length * PARAGRAPH_HEIGHT + words * WORD_HEIGHT)}px"></div>`;
  }
  box.innerHTML = html || '<div class="srcEmpty">No speech above this level. Lower Min. level or choose Off to restore all words.</div>';
  observer = new IntersectionObserver((entries) => entries.forEach(onChunkMoved), { root: box, rootMargin: "1200px 0px" });
  box.querySelectorAll(".chunk").forEach((c) => observer!.observe(c));
  box.addEventListener("scroll", onScroll, { passive: true });
}

function onChunkMoved({ target, isIntersecting }: IntersectionObserverEntry) {
  const chunk = target as HTMLElement;
  const filled = chunk.dataset.on;
  if (isIntersecting && !filled) fillChunk(chunk);
  else if (!isIntersecting && filled && !chunk.contains(document.getSelection()?.anchorNode || null)) {
    chunk.style.minHeight = `${chunk.offsetHeight}px`;
    chunk.innerHTML = "";
    delete chunk.dataset.on;
  }
}

function fillChunk(chunk: HTMLElement) {
  const from = Number(chunk.dataset.c) * CHUNK;
  chunk.innerHTML = open!.paragraphs
    .slice(from, from + CHUNK)
    .map(paragraphHtml)
    .join("");
  chunk.dataset.on = "1";
  chunk.style.minHeight = "";
  highlight(chunk);
}

function paragraphHtml({ first, last, speaker }: Paragraph) {
  const { words } = open!;
  const name = speaker ? `${speakerHtml(speaker)} · ` : "";
  const text = words.slice(first, last + 1).map((w, k) => `<span data-i="${first + k}">${esc(w[0])}</span> `);
  return `<div class="para" data-first="${first}" data-last="${last}"><div class="paraHead label">${name}${hms(words[first][1])}</div><p>${text.join("")}</p></div>`;
}

/** A name in the transcript; speakers.ts turns it into a text field on click. */
function speakerHtml(speaker: string) {
  const why = open!.file.transcript?.why[speaker];
  const title = `${why ? `Recognised: ${why}. ` : ""}Click to correct the name`;
  return `<button class="spk" data-speaker="${esc(speaker)}" title="${esc(title)}" style="color:${speakerColor(speaker)}">${esc(speakerLabel(speaker))}</button>`;
}

// ---------- highlights: spoken word, search hits, used passages ----------
const HIGHLIGHTS = ["now", "hit", "hitCur", "used"];

/** Shows the current state on every filled chunk. */
export function refreshHighlights() {
  for (const c of HIGHLIGHTS) document.querySelectorAll(`#transcript .${c}`).forEach((x) => x.classList.remove(c));
  document.querySelectorAll<HTMLElement>("#transcript .chunk[data-on]").forEach(highlight);
}

function highlight(chunk: HTMLElement) {
  const { words, now, hits, used } = open!;
  const add = (first: number, last: number, name: string) => {
    for (let i = Math.max(0, first); i <= last; i++) chunk.querySelector(`[data-i="${i}"]`)?.classList.add(name);
  };
  add(now, now, "now");
  for (const at of hits.at) add(at, at + hits.length - 1, "hit");
  if (hits.at.length) add(hits.at[hits.current], hits.at[hits.current] + hits.length - 1, "hitCur");
  for (const [from, to] of used) add(wordAt(words, from + 0.01), wordAt(words, to - 0.01), "used");
}

/** Marks passages again after the script changed. */
export function refreshUsed() {
  if (!open) return;
  open.used = usedRanges(open.file.path);
  refreshHighlights();
  drawOverview();
}

export function setNow(i: number) {
  if (!open || i === open.now) return;
  open.now = i;
  document.querySelector("#transcript .now")?.classList.remove("now");
  document.querySelector(`#transcript [data-i="${i}"]`)?.classList.add("now");
}

// ---------- scrolling ----------
let autoScrolling = false; // our own scrolling, not the user's
let scrollTimer = 0;

export function setFollow(follow: boolean) {
  open!.follow = follow;
  $("#followBtn").hidden = follow;
}

/** Scrolling by hand while it plays stops following the playhead. */
function onScroll() {
  if (!autoScrolling && !audio.paused) setFollow(false);
  drawOverview();
}

export function scrollToWord(i: number, smooth = true) {
  const box = $("#transcript");
  autoScrolling = true;
  const distance = distanceTo(box, i);
  if (smooth && Math.abs(distance) < box.clientHeight * 1.5) box.scrollBy({ top: distance, behavior: "smooth" });
  else jump(box, i);
  clearTimeout(scrollTimer);
  scrollTimer = window.setTimeout(() => (autoScrolling = false), 700);
}

/** Far jumps are instant. Chunks filled on the way change heights, so re-aim a few times. */
function jump(box: HTMLElement, i: number, tries = 6) {
  const distance = distanceTo(box, i);
  if (Math.abs(distance) <= 4 || tries < 0) return;
  box.scrollTop += distance;
  requestAnimationFrame(() => box.isConnected && jump(box, i, tries - 1));
}

/** How far to scroll until a word sits in the upper third. */
function distanceTo(box: HTMLElement, i: number) {
  const group = Math.floor(open!.paragraphs.findIndex((p) => p.last >= i) / CHUNK);
  const chunk = box.querySelector<HTMLElement>(`.chunk[data-c="${group}"]`);
  if (!chunk) return 0;
  if (!chunk.dataset.on) fillChunk(chunk);
  const word = chunk.querySelector(`[data-i="${i}"]`) || chunk;
  return word.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight * 0.3;
}

/** Keeps the spoken word on screen while following. */
export function followNow() {
  if (!open?.follow || open.now < 0) return;
  const word = document.querySelector(`#transcript [data-i="${open.now}"]`)?.getBoundingClientRect();
  const box = $("#transcript").getBoundingClientRect();
  if (!word || word.top < box.top + 40 || word.bottom > box.bottom - 60) scrollToWord(open.now);
}

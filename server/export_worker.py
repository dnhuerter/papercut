#!/usr/bin/env python3
"""Rough cut for the audio editor: AAF + one WAV per track + a mix WAV + a cut list.

    python export_worker.py plan.json

Runs as a separate process (like whisper_worker.py) so it can use a Python that has
pyaaf2 installed. Without pyaaf2 it still writes the WAVs and the cut list.

plan.json:
  {"title": str, "out": folder, "ffmpeg": path,
   "items": [{"type": "text", "text": str},
             {"type": "clip", "source": path, "name": str, "speaker": str|null,
              "text": str, "parts": [[start, end], ...]}]}

Timeline rules
- 48 kHz, 24-bit. Every recording keeps its channel count (mono or stereo).
- Clip parts (cuts inside a clip) follow each other without a gap.
- Script text between clips becomes silence of its estimated reading time
  (150 words per minute, at least 0.5 s), so the host can be recorded into it.
- Every position is an integer sample count; nothing accumulates rounding error.
- Each recording (and each speaker within it) gets its own track.
- The AAF embeds the full recordings, so both edges of every clip can be extended.
"""

from __future__ import annotations

import hashlib
import json
import re
import shutil
import struct
import subprocess
import sys
import time
import wave
from pathlib import Path

RATE = 48000
WIDTH = 3  # bytes per sample (24-bit)
WPM = 150
MIN_GAP = 0.5
REPEAT_MIN = 0.5  # seconds of overlap that count as the same passage used twice
DRIFT_WARN = 0.02  # seconds between declared and decoded length
SPARE = 2 * 1024**3  # free disk space to keep


def step(msg: str) -> None:
    print("STEP " + msg, flush=True)


def hms(t: float, ms: bool = True) -> str:
    t = max(0.0, t)
    h, rem = divmod(t, 3600)
    m, s = divmod(rem, 60)
    return f"{int(h):02d}:{int(m):02d}:{s:06.3f}" if ms else f"{int(h):02d}:{int(m):02d}:{int(s):02d}"


def speaker_label(s: str | None) -> str | None:
    if not s:
        return None
    m = re.match(r"^SPEAKER_(\d+)$", s)
    return f"Speaker {int(m[1]) + 1}" if m else s


def safe(name: str) -> str:
    name = re.sub(r"\s*:\s*", " - ", name)
    name = re.sub(r'[\\/*?"<>|\x00-\x1f]+', "-", name)
    return re.sub(r"\s+", " ", name).strip(" .") or "Untitled"


def short(text: str, n: int = 60) -> str:
    text = " ".join((text or "").split())
    return text if len(text) <= n else text[: n - 1] + "…"


# ---------- sources ----------
def probe(ff: str, path: str) -> dict:
    """Declared duration, sample rate and channels as the file's header states them."""
    err = subprocess.run([ff, "-hide_banner", "-i", path], capture_output=True, text=True).stderr
    d = re.search(r"Duration: (\d+):(\d+):(\d+\.\d+)", err)
    a = re.search(r"Audio: ([^,\n]+), (\d+) Hz, ([^,\n]+)", err)
    if not a:
        raise ValueError(f"No audio found in {Path(path).name}")
    layout = a[3].strip()
    ch = 1 if layout == "mono" else 2 if layout == "stereo" else int((re.match(r"(\d+)", layout) or [0, 2])[1])
    return {
        "codec": a[1].strip(),
        "rate": int(a[2]),
        "channels": ch,
        "declared": int(d[1]) * 3600 + int(d[2]) * 60 + float(d[3]) if d else None,
    }


class _WavRead(wave.Wave_read):
    """wave.Wave_read that also reads WAVE_FORMAT_EXTENSIBLE PCM, which ffmpeg writes for
    24-bit audio. Python reads that itself from 3.12 on; the Whisper venv may be 3.11."""

    def _read_fmt_chunk(self, chunk):
        head = chunk.read(16)
        try:
            tag, self._nchannels, self._framerate, _, _, bits = struct.unpack_from("<HHLLHH", head)
        except struct.error:
            raise EOFError from None
        if tag == 0xFFFE:  # extensible: the real format is the first two bytes of the sub-format GUID
            ext = chunk.read(24)
            if len(ext) < 10:
                raise EOFError
            tag = struct.unpack_from("<H", ext, 8)[0]
        if tag != 1:
            raise wave.Error(f"unknown format: {tag!r}")
        self._sampwidth = (bits + 7) // 8
        if not self._sampwidth or not self._nchannels:
            raise wave.Error("bad sample width or channel count")
        self._framesize = self._nchannels * self._sampwidth
        self._comptype = "NONE"
        self._compname = "not compressed"


def open_wav(path) -> wave.Wave_read:
    return wave.open(str(path), "rb") if sys.version_info >= (3, 12) else _WavRead(str(path))


def wav_params(path: Path):
    try:
        with open_wav(path) as w:
            return w.getframerate(), w.getsampwidth(), w.getnchannels(), w.getnframes()
    except (wave.Error, EOFError, OSError):
        return None


def convert(ff: str, src: str, dest: Path, channels: int) -> None:
    """48 kHz / 24-bit PCM, same channel count (more than two channels become stereo)."""
    p = wav_params(Path(src))
    if p and p[0] == RATE and p[1] == WIDTH and p[2] == channels:
        shutil.copyfile(src, dest)  # already right: keep it bit for bit
        return
    r = subprocess.run(
        [ff, "-v", "error", "-y", "-i", src, "-vn", "-ar", str(RATE), "-ac", str(channels), "-c:a", "pcm_s24le", "-rf64", "auto", str(dest)],
        capture_output=True,
        text=True,
    )
    if r.returncode:
        raise ValueError(f"Could not convert {Path(src).name}: {r.stderr.strip()[:300]}")


def pcm_hash(path: Path) -> str:
    h = hashlib.sha1()
    with open_wav(path) as w:
        while True:
            b = w.readframes(RATE * 10)
            if not b:
                break
            h.update(b)
    return h.hexdigest()


def to_stereo(data: bytes) -> bytes:
    out = bytearray(len(data) * 2)
    for b in range(WIDTH):
        out[b :: 2 * WIDTH] = data[b::WIDTH]
        out[WIDTH + b :: 2 * WIDTH] = data[b::WIDTH]
    return bytes(out)


# ---------- timeline (pure, unit-tested in tests/test_export_worker.py) ----------
def timeline(items: list, srcs: dict):
    """Place the script on the timeline, in samples. Pure: no files are read or written.

    srcs maps a source path to {"name", "channels", "frames"} (frames = decoded length).
    Returns (events, texts, lanes, lane_keys, total, warnings).
    """
    warnings: list[str] = []
    events = []  # {pos, length, source, start, lane, clip}
    texts = []  # moderation gaps
    lanes: dict[tuple, dict] = {}
    pos = 0
    clip_no = 0
    for it in items:
        if it.get("type") == "text":
            words = len((it.get("text") or "").split())
            if not words:
                continue
            gap = round(max(MIN_GAP, words * 60 / WPM) * RATE)
            texts.append({"pos": pos, "length": gap, "text": it["text"].strip()})
            pos += gap
            continue
        clip_no += 1
        s = srcs[it["source"]]
        key = (it["source"], it.get("speaker") or None)
        if key not in lanes:
            spk = speaker_label(it.get("speaker"))
            lanes[key] = {"name": Path(s["name"]).stem + (f" · {spk}" if spk else ""), "source": it["source"], "channels": s["channels"]}
        parts = it.get("parts") or []
        for a, b in parts:
            start, end = round(float(a) * RATE), round(float(b) * RATE)
            if end > s["frames"]:
                warnings.append(
                    f"Clip {clip_no} ({short(it.get('text', ''), 40)}) ends "
                    f"{(end - s['frames']) / RATE:.2f} s after the end of {s['name']}; shortened."
                )
                end = s["frames"]
            if end - start <= 0:
                continue
            events.append(
                {"pos": pos, "length": end - start, "source": it["source"], "start": start, "lane": key, "clip": clip_no, "text": it.get("text", "")}
            )
            pos += end - start
    total = pos
    if not events:
        raise ValueError("The clips in this script contain no audio.")
    lane_keys = sorted(lanes, key=lambda k: (list(srcs).index(k[0]), k[1] or ""))
    for n, k in enumerate(lane_keys, 1):
        lanes[k]["no"] = n
    return events, texts, lanes, lane_keys, total, warnings


def find_repeats(events: list, srcs: dict):
    """Pairs of clips that use at least REPEAT_MIN seconds of the same recording."""
    warnings: list[str] = []
    repeats = []
    for i, e in enumerate(events):
        for f in events[i + 1 :]:
            if f["source"] != e["source"] or f["clip"] == e["clip"]:
                continue
            ov = min(e["start"] + e["length"], f["start"] + f["length"]) - max(e["start"], f["start"])
            if ov >= REPEAT_MIN * RATE:
                pair = (e["clip"], f["clip"])
                if pair in [r[0] for r in repeats]:
                    continue
                repeats.append((pair, ov))
                warnings.append(
                    f"Used twice: clip {e['clip']} and clip {f['clip']} share {ov / RATE:.1f} s of "
                    f"{srcs[e['source']]['name']} (from {hms(max(e['start'], f['start']) / RATE, False)}). "
                    f"\u201c{short(f['text'], 50)}\u201d"
                )
    return repeats, warnings


# ---------- steps of the export ----------
def read_sources(ff: str, clips: list) -> dict:
    """The recordings the script uses, in order of first use."""
    srcs: dict[str, dict] = {}
    for it in clips:
        if it["source"] in srcs:
            continue
        if not Path(it["source"]).is_file():
            raise ValueError(f"Recording not found: {it.get('name') or Path(it['source']).name}")
        info = probe(ff, it["source"])
        info["channels"] = min(2, max(1, info["channels"]))
        srcs[it["source"]] = {"name": it.get("name") or Path(it["source"]).name, "path": it["source"], **info}
    return srcs


def check_space(srcs: dict, out: Path) -> None:
    need = sum((s["declared"] or 0) * RATE * WIDTH * s["channels"] for s in srcs.values()) * 2.2
    free = shutil.disk_usage(out).free
    if need + SPARE > free:
        raise ValueError(f"Not enough disk space: the export needs about {need / 1024**3:.1f} GB, {free / 1024**3:.1f} GB are free.")


def convert_sources(ff: str, srcs: dict, media: Path) -> None:
    """Every recording as a 48 kHz WAV; adds its path and its real length to srcs."""
    for i, s in enumerate(srcs.values(), 1):
        step(f"Converting recording {i} of {len(srcs)}: {s['name']}")
        s["wav"] = media / f"{i:02d}.wav"
        convert(ff, s["path"], s["wav"], s["channels"])
        params = wav_params(s["wav"])
        if not params:
            raise ValueError(f"Could not read the converted audio of {s['name']}.")
        s["frames"] = params[3]
        s["decoded"] = s["frames"] / RATE


def check_drift(srcs: dict):
    """Header length vs what actually decodes, and resampling."""
    warnings: list[str] = []
    for s in srcs.values():
        if s["declared"] is not None and abs(s["declared"] - s["decoded"]) > DRIFT_WARN:
            diff = s["decoded"] - s["declared"]
            warnings.append(
                f"Drift: {s['name']} says it is {hms(s['declared'])} long but decodes to {hms(s['decoded'])} "
                f"({diff:+.3f} s). Players that trust the header can drift by up to that much towards the end. "
                "The export uses the decoded audio, the same as the transcript."
            )
    resampled = [f"{s['name']} ({s['rate']} Hz)" for s in srcs.values() if s["rate"] != RATE]
    checks = {
        "drift": (
            f"warning: {len(warnings)} recording(s) with a length mismatch" if warnings else "ok: every recording decodes to its stated length"
        ),
        "sample_rate": ("converted to 48 kHz, sample-exact: " + ", ".join(resampled) if resampled else "ok: every recording is 48 kHz"),
    }
    return checks, warnings


def find_same_audio(srcs: dict) -> list:
    """Names of recordings that hold exactly the same audio, one warning per group."""
    by_hash: dict[str, list[str]] = {}
    for s in srcs.values():
        by_hash.setdefault(pcm_hash(s["wav"]), []).append(s["name"])
    return ["Duplicate recording: " + " and ".join(names) + " contain exactly the same audio." for names in by_hash.values() if len(names) > 1]


def duplicates_check(repeats: int, same: int) -> str:
    found = []
    if repeats:
        found.append(f"{repeats} passage(s) used twice")
    if same:
        found.append(f"{same} duplicate recording(s)")
    return "warning: " + "; ".join(found) if found else "ok: no passage used twice, no duplicate recordings"


def write_tracks(folder: Path, srcs: dict, lanes: dict, lane_keys: list, events: list, total: int) -> None:
    """One WAV per track, all exactly `total` samples long."""
    folder.mkdir(exist_ok=True)
    for k in lane_keys:
        lane = lanes[k]
        ch = lane["channels"]
        path = folder / f"{lane['no']:02d} {safe(lane['name'])}.wav"
        with wave.open(str(path), "wb") as w, open_wav(srcs[lane["source"]]["wav"]) as r:
            w.setparams((ch, WIDTH, RATE, 0, "NONE", "not compressed"))
            cur = 0
            for e in events:
                if e["lane"] != k:
                    continue
                silence(w, (e["pos"] - cur) * ch)
                copy(r, w, e["start"], e["length"])
                cur = e["pos"] + e["length"]
            silence(w, (total - cur) * ch)
        lane["file"] = str(path)


def write_mix(path: Path, srcs: dict, events: list, total: int) -> None:
    """Everything in a row, stereo."""
    readers = {}
    try:
        with wave.open(str(path), "wb") as w:
            w.setparams((2, WIDTH, RATE, 0, "NONE", "not compressed"))
            cur = 0
            for e in events:
                silence(w, (e["pos"] - cur) * 2)
                r = readers.get(e["source"]) or readers.setdefault(e["source"], open_wav(srcs[e["source"]]["wav"]))
                copy(r, w, e["start"], e["length"], stereo=srcs[e["source"]]["channels"] == 1)
                cur = e["pos"] + e["length"]
            silence(w, (total - cur) * 2)
    finally:
        for r in readers.values():
            r.close()


def load_aaf2():
    try:
        import aaf2
    except ImportError:
        return None
    return aaf2


def aaf_lengths(aaf2, path: Path, recordings: int) -> dict:
    """Reads the finished AAF back: the length of every track in it."""
    with aaf2.open(str(path), "r") as f:
        comp = next(f.content.compositionmobs())
        lengths = {f"AAF \u00b7 {slot.name}": slot.segment.length for slot in comp.slots}
        embedded = len(list(f.content.essencedata))
    if embedded != recordings:
        raise ValueError("AAF check failed: not every recording is embedded.")
    return lengths


def check_sync(lengths: dict, total: int) -> str:
    off = {k: v for k, v in lengths.items() if v != total}
    if off:
        raise ValueError("Track check failed, lengths differ: " + ", ".join(f"{k} {v}" for k, v in off.items()))
    return f"ok: tracks, mix and AAF ({len(lengths)} in all) are exactly {total} samples ({hms(total / RATE)}) long"


# ---------- the export ----------
def build(plan: dict) -> dict:
    out = Path(plan["out"])
    title = plan.get("title") or "Rough cut"
    clips = [it for it in plan["items"] if it.get("type") == "clip"]
    if not clips:
        raise ValueError("The script contains no clips yet. Drag passages from a recording into it first.")
    media = out / ".media"
    media.mkdir(parents=True, exist_ok=True)

    step("Reading recordings")
    srcs = read_sources(plan["ffmpeg"], clips)
    check_space(srcs, out)
    convert_sources(plan["ffmpeg"], srcs, media)
    checks, warnings = check_drift(srcs)

    step("Checking for duplicates")
    same = find_same_audio(srcs)
    events, texts, lanes, lane_keys, total, timeline_warnings = timeline(plan["items"], srcs)
    repeats, repeat_warnings = find_repeats(events, srcs)
    warnings += same + timeline_warnings + repeat_warnings
    checks["duplicates"] = duplicates_check(len(repeats), len(same))

    step("Writing tracks")
    write_tracks(out / "Tracks", srcs, lanes, lane_keys, events, total)
    step("Writing the mix")
    mix = out / f"{safe(title)} - Mix.wav"
    write_mix(mix, srcs, events, total)
    files = {"mix": str(mix)}
    lengths = {lanes[k]["name"]: wav_params(Path(lanes[k]["file"]))[3] for k in lane_keys}
    lengths["Mix"] = wav_params(mix)[3]

    aaf2 = load_aaf2()
    if aaf2:
        step("Writing the AAF")
        aaf_path = out / f"{safe(title)}.aaf"
        write_aaf(aaf2, aaf_path, title, srcs, lanes, lane_keys, events, total)
        files["aaf"] = str(aaf_path)
        lengths.update(aaf_lengths(aaf2, aaf_path, len(srcs)))
        checks["aaf"] = f"ok: {len(lane_keys)} track(s), {len(srcs)} recording(s) embedded in full"
    else:
        checks["aaf"] = "skipped: pyaaf2 is not installed (run the setup again)"
        warnings.append(
            "No AAF written: pyaaf2 is missing. Run 'Setup ScriptToPod.command' once, then export again. "
            "The track WAVs are there and line up from 00:00:00."
        )

    step("Checking")
    checks["sync"] = check_sync(lengths, total)
    shutil.rmtree(media, ignore_errors=True)

    result = {
        "title": title,
        "folder": str(out),
        "duration": total / RATE,
        "files": files,
        "tracks": [{key: lanes[k][key] for key in ("no", "name", "file", "channels")} for k in lane_keys],
        "clips": len(clips),
        "regions": len(events),
        "gaps": len(texts),
        "checks": checks,
        "warnings": warnings,
    }
    (out / "Cut list.txt").write_text(cut_list(result, srcs, lanes, events, texts), "utf-8")
    files["cutlist"] = str(out / "Cut list.txt")
    (out / "export.json").write_text(json.dumps(result, ensure_ascii=False, indent=1), "utf-8")
    return result


def silence(w, samples: int) -> None:
    while samples > 0:
        n = min(samples, RATE * 2)
        w.writeframesraw(bytes(n * WIDTH))
        samples -= n


def copy(r, w, start: int, length: int, stereo: bool = False) -> None:
    r.setpos(start)
    left = length
    while left > 0:
        data = r.readframes(min(left, RATE * 10))
        if not data:
            raise ValueError("A recording ended early while copying.")
        left -= len(data) // (WIDTH * r.getnchannels())
        w.writeframesraw(to_stereo(data) if stereo else data)


def write_aaf(aaf2, path: Path, title: str, srcs, lanes, lane_keys, events, total) -> None:
    with aaf2.open(str(path), "w") as f:
        comp = f.create.CompositionMob(title)
        f.content.mobs.append(comp)
        slots = {}
        for k in lane_keys:
            slot = comp.create_sound_slot(RATE)
            slot.name = lanes[k]["name"]
            slot["PhysicalTrackNumber"].value = lanes[k]["no"]
            slots[k] = slot
        masters = {}
        for src, s in srcs.items():
            m = f.create.MasterMob(s["name"])
            f.content.mobs.append(m)
            es = m.import_audio_essence(str(s["wav"]), edit_rate=RATE)
            masters[src] = (m, es.slot_id)
        cursor = {k: 0 for k in lane_keys}
        for e in events:
            k = e["lane"]
            if e["pos"] > cursor[k]:
                slots[k].segment.components.append(f.create.Filler("sound", e["pos"] - cursor[k]))
            m, sid = masters[e["source"]]
            slots[k].segment.components.append(m.create_source_clip(sid, e["start"], e["length"], "sound"))
            cursor[k] = e["pos"] + e["length"]
        for k in lane_keys:
            if total > cursor[k]:
                slots[k].segment.components.append(f.create.Filler("sound", total - cursor[k]))
            slots[k].segment.length = total


def cut_list(result, srcs, lanes, events, texts) -> str:
    L = [
        f"{result['title']} - rough cut",
        f"Exported {time.strftime('%Y-%m-%d %H:%M')} by ScriptToPod",
        "",
        f"Length {hms(result['duration'])}  ·  48 kHz / 24-bit  ·  {len(result['tracks'])} track(s)  ·  "
        f"{result['clips']} clip(s)  ·  {result['gaps']} gap(s) for script text",
        "",
    ]
    L.append("FILES")
    if result["files"].get("aaf"):
        L.append(f"  {Path(result['files']['aaf']).name}  (open in Pro Tools, Logic, Nuendo, Resolve ...; recordings embedded in full)")
    for t in result["tracks"]:
        L.append(f"  Tracks/{Path(t['file']).name}  ({'mono' if t['channels'] == 1 else 'stereo'})")
    L.append(f"  {Path(result['files']['mix']).name}  (everything in a row, to listen through)")
    L.append("  All tracks start at 00:00:00 and have exactly the same length.")
    L += ["", "CHECKS"] + [f"  {k}: {v}" for k, v in result["checks"].items()]
    if result["warnings"]:
        L += ["", "PLEASE LOOK AT"] + [f"  - {w}" for w in result["warnings"]]
    L += ["", "TIMELINE", "  position      length    track / source in -> out"]
    rows = [(e["pos"], "clip", e) for e in events] + [(t["pos"], "text", t) for t in texts]
    last_clip = None
    for pos, kind, x in sorted(rows, key=lambda r: (r[0], r[1] == "clip")):
        if kind == "text":
            L.append(f"  {hms(pos / RATE)}  {x['length'] / RATE:7.2f}s  [script] {short(x['text'], 90)}")
            continue
        s = srcs[x["source"]]
        head = f"clip {x['clip']}" if x["clip"] != last_clip else "  cut"
        last_clip = x["clip"]
        L.append(
            f"  {hms(pos / RATE)}  {x['length'] / RATE:7.2f}s  {head:>7}  {lanes[x['lane']]['no']:02d} "
            f"{s['name']}  {hms(x['start'] / RATE)} -> {hms((x['start'] + x['length']) / RATE)}"
            + (f"  \u201c{short(x['text'], 50)}\u201d" if head.startswith("clip") else "")
        )
    return "\n".join(L) + "\n"


def main() -> None:
    plan = json.loads(Path(sys.argv[1]).read_text("utf-8"))
    out = Path(plan["out"])
    try:
        result = build(plan)
        (out / ".result.json").write_text(json.dumps(result, ensure_ascii=False), "utf-8")
    except Exception as e:  # noqa: BLE001
        shutil.rmtree(out / ".media", ignore_errors=True)
        print("ERROR " + str(e), flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()

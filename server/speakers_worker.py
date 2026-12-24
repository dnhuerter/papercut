"""Who speaks when, and what their names are.

    <python> server/speakers_worker.py <audio> <transcript.json> <out.json> [--hints hints.json]

1. Voices: every transcript segment (long ones split into ~6 s pieces) gets a voice fingerprint
   (Resemblyzer, Apache-2.0, model ships inside the package). Fingerprints are grouped by similarity,
   so each group is one voice: S1, S2, ... in order of first appearance.
2. Pitch: median fundamental frequency per voice, only as a hint ("lower" / "higher" voice).
3. Names, collected from every clue that is available and weighed:
   - the speaker introduces themselves ("ich bin …", "mein Name ist …", "I'm …")
   - the speaker is addressed ("Thanks, Alex" -> previous voice, "Sam, how …?" -> next voice)
   - file metadata (artist, comment, title …), file and folder names
   - hints from the app: names and roles from the scripts (e.g. "MOD", "O-TON Guest")
   A role such as host/moderation goes to the voice that asks most questions.
Output JSON: {"speakers": [...], "segments": [{"start", "end", "speaker"}]}
"""

import argparse
import json
import os
import re
import shutil
import subprocess
from collections import defaultdict
from pathlib import Path

import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument("audio")
ap.add_argument("transcript")
ap.add_argument("out")
ap.add_argument("--hints", default=None)
ap.add_argument("--threshold", type=float, default=0.78)
a = ap.parse_args()
SR = 16000


def ffmpeg_bin():
    found = shutil.which("ffmpeg") or next((c for c in ("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg") if os.path.exists(c)), None)
    if found:
        return found
    import imageio_ffmpeg

    return imageio_ffmpeg.get_ffmpeg_exe()


def load_audio(path):
    raw = subprocess.run(
        [ffmpeg_bin(), "-v", "quiet", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True
    ).stdout
    return np.frombuffer(raw, dtype=np.float32)


def metadata_text(path):
    """Tags (artist, comment, title, BWF description …) plus file and folder names."""
    try:
        err = subprocess.run([ffmpeg_bin(), "-hide_banner", "-i", path], capture_output=True, text=True, timeout=30).stderr
    except Exception:  # noqa: BLE001
        err = ""
    tags = {}
    for line in err.splitlines():
        m = re.match(r"^\s{4,}([A-Za-z_]+)\s*:\s*(.+)$", line)
        if m and m.group(1).lower() not in (
            "encoder",
            "duration",
            "major_brand",
            "minor_version",
            "compatible_brands",
            "handler_name",
            "vendor_id",
            "creation_time",
        ):
            tags[m.group(1).lower()] = m.group(2).strip()
    p = Path(path)
    return tags, f"{p.parent.name} {p.stem}".replace("_", " ")


# ---------- voices ----------
def units(segments):
    """Pieces of speech to fingerprint: segments, long ones cut at word boundaries (~6 s)."""
    out = []
    for s in segments:
        words = [w for w in s.get("words") or [] if "start" in w]
        if not words or s["end"] - s["start"] <= 8:
            out.append((s["start"], s["end"]))
            continue
        piece = words[0]["start"]
        for w in words:
            if w["end"] - piece >= 6:
                out.append((piece, w["end"]))
                piece = w["end"]
        if s["end"] - piece > 0.8:
            out.append((piece, s["end"]))
    return [(s, e) for s, e in out if e - s >= 0.6]


def cluster(emb, weights, threshold):
    """Average-linkage grouping on cosine similarity; stops when groups are no longer alike."""
    groups = [[i] for i in range(len(emb))]
    cent = [emb[i].copy() for i in range(len(emb))]
    while len(groups) > 1:
        c = np.array([v / np.linalg.norm(v) for v in cent])
        sim = c @ c.T
        np.fill_diagonal(sim, -1)
        i, j = np.unravel_index(np.argmax(sim), sim.shape)
        if sim[i, j] < threshold:
            break
        wi, wj = sum(weights[k] for k in groups[i]), sum(weights[k] for k in groups[j])
        cent[i] = (cent[i] * wi + cent[j] * wj) / (wi + wj)
        groups[i] += groups[j]
        del groups[j], cent[j]
    # tiny groups (< 4 % of speech and under 20 s) are usually noise: fold them into the nearest voice
    total = sum(weights)
    while len(groups) > 1:
        sizes = [sum(weights[k] for k in g) for g in groups]
        small = min(range(len(groups)), key=lambda g: sizes[g])
        if sizes[small] >= max(0.04 * total, 0) or sizes[small] >= 20:
            break
        c = np.array([v / np.linalg.norm(v) for v in cent])
        sims = c @ c[small]
        sims[small] = -2
        target = int(np.argmax(sims))
        groups[target] += groups[small]
        del groups[small], cent[small]
    label = {}
    for g in groups:
        for k in g:
            label[k] = groups.index(g)
    return label


def pitch_hz(wav):
    try:
        import librosa

        f0 = librosa.yin(wav[: SR * 60], fmin=60, fmax=400, sr=SR, frame_length=1024)
        rms = librosa.feature.rms(y=wav[: SR * 60], frame_length=1024, hop_length=256)[0][: len(f0)]
        voiced = f0[: len(rms)][rms > np.percentile(rms, 60)]
        return float(np.median(voiced)) if len(voiced) else None
    except Exception:  # noqa: BLE001
        return None


# ---------- names ----------
NAME = r"([A-ZÄÖÜ][a-zäöüß]+(?:[- ][A-ZÄÖÜ][a-zäöüß]+)?)"
STOP = {
    "Ich",
    "Und",
    "Das",
    "Die",
    "Der",
    "Wir",
    "Sie",
    "Es",
    "Er",
    "Hallo",
    "Danke",
    "Ja",
    "Nein",
    "Also",
    "Heute",
    "Hier",
    "Willkommen",
    "Herzlich",
    "Guten",
    "Tag",
    "Morgen",
    "Abend",
    "Mal",
    "Okay",
    "So",
    "Na",
    "Gut",
    "Genau",
    "Folge",
    "Podcast",
    "Thank",
    "Thanks",
    "Hello",
    "Welcome",
    "The",
    "And",
    "Yes",
    "No",
    "Well",
    "Today",
    "Most",
    "Wanted",
    "Interview",
    "Take",
}
SELF = [
    r"\bich bin (?:die |der )?" + NAME,
    r"\bmein name ist " + NAME,
    r"\bich hei(?:ß|ss)e " + NAME,
    r"\bhier (?:ist|spricht) " + NAME,
    r"\bI'?m " + NAME,
    r"\bmy name is " + NAME,
    r"\bthis is " + NAME,
]
GUEST = [
    r"\b(?:zu gast (?:ist|sind)|bei mir (?:ist|zu gast ist)|begrüße|begrüßen|willkommen,?)\s+(?:heute\s+)?(?:die |der |den )?" + NAME,
    r"\b(?:joining me|my guest(?: today)? is|welcome,?)\s+" + NAME,
]


def clean(n):
    parts = [p for p in re.split(r"\s+", n.strip()) if p not in STOP]
    return " ".join(parts) if parts else None


def name_votes(segs, seg_spk, voices, hints, meta):
    votes = defaultdict(lambda: defaultdict(float))
    why = defaultdict(lambda: defaultdict(list))
    full = set()  # full names seen anywhere, to expand first names
    tags, fileinfo = meta
    meta_text = " ".join(tags.values()) + " " + fileinfo
    for m in re.finditer(r"([A-ZÄÖÜ][a-zäöüß]+ [A-ZÄÖÜ][a-zäöüß]+(?:-[A-ZÄÖÜ][a-zäöüß]+)?)", meta_text):
        if not set(m.group(1).split()) & STOP:
            full.add(m.group(1))
    for h in hints.get("names", []):
        full.add(h)
    text_all = " ".join(s.get("text", "") for s in segs)
    for m in re.finditer(r"([A-ZÄÖÜ][a-zäöüß]+ [A-ZÄÖÜ][a-zäöüß]+)", text_all):
        if not set(m.group(1).split()) & STOP:
            full.add(m.group(1))

    def expand(n):
        n = clean(n) or ""
        if not n:
            return None
        for f in sorted(full, key=len, reverse=True):
            if f == n or f.split()[0] == n.split()[0]:
                return f
        return n

    def add(spk, n, w, reason):
        n = expand(n)
        if spk is None or not n:
            return
        votes[spk][n] += w
        why[spk][n].append(reason)

    order = [s for s in range(len(segs))]
    for i in order:
        s, spk, txt = segs[i], seg_spk[i], segs[i].get("text", "").strip()
        nxt = next((seg_spk[j] for j in range(i + 1, min(i + 4, len(segs))) if seg_spk[j] != spk), None)
        prv = next((seg_spk[j] for j in range(i - 1, max(-1, i - 4), -1) if seg_spk[j] != spk), None)
        for pat in SELF:
            for m in re.finditer(pat, txt, re.I):
                add(spk, m.group(1), 3, f"says “{m.group(0)}”")
        for pat in GUEST:
            for m in re.finditer(pat, txt, re.I):
                add(nxt, m.group(1), 1.5, f"introduced as guest: “{m.group(0)}”")
        m = re.match(r"^(?:danke|vielen dank|thanks|thank you)[, ]+" + NAME, txt, re.I)
        if m:
            add(prv, m.group(1), 2, f"thanked: “{m.group(0)}”")
        m = re.match(r"^" + NAME + r",\s", txt)
        if m and clean(m.group(1)) and "?" in txt:
            add(nxt, m.group(1), 2, f"asked: “{txt[:60]}”")
        for m in re.finditer(r",\s*" + NAME + r"\s*\?", txt):
            if clean(m.group(1)):
                add(nxt, m.group(1), 1.5, f"asked: “…{m.group(0)}”")

    # metadata roles: "Gast: X", "Host: X", "Moderation: X"
    questions = defaultdict(int)
    for i, s in enumerate(segs):
        questions[seg_spk[i]] += s.get("text", "").count("?")
    host = max(voices, key=lambda v: questions[v]) if voices else None
    for role, w_host in (
        (r"(?:host|moderation|moderator(?:in)?|mod)\s*:\s*" + NAME, True),
        (r"(?:gast|guest|interviewpartner(?:in)?)\s*:\s*" + NAME, False),
    ):
        for m in re.finditer(role, meta_text, re.I):
            target = host if w_host else next((v for v in voices if v != host), None)
            add(target, m.group(1), 1.5, f"file info: “{m.group(0)}”")
    # an artist tag on a one-voice file, or the voice that talks most
    artist = tags.get("artist") or tags.get("album_artist") or tags.get("iart")
    if artist and voices:
        talk = {v: sum(s["end"] - s["start"] for i, s in enumerate(segs) if seg_spk[i] == v) for v in voices}
        main = max(talk, key=talk.get)
        add(main, artist, 2 if len(voices) == 1 else 0.6, f"file artist tag: “{artist}”")
    # script roles: host-type role goes to the voice that asks most
    for r in hints.get("roles", []):
        if r.get("kind") == "host" and r.get("name"):
            add(host, r["name"], 1, f"script role “{r.get('label')}”")
    return votes, why, host


def main():
    raw = json.load(open(a.transcript, encoding="utf-8"))
    segs = [s for s in raw.get("segments", []) if s.get("end", 0) > s.get("start", 0)]
    hints = json.load(open(a.hints, encoding="utf-8")) if a.hints and os.path.exists(a.hints) else {}
    wav = load_audio(a.audio)
    from resemblyzer import VoiceEncoder

    enc = VoiceEncoder("cpu", verbose=False)
    us = units(segs)
    emb, weights = [], []
    for s, e in us:
        piece = wav[int(s * SR) : int(e * SR)]
        emb.append(enc.embed_utterance(piece) if len(piece) > SR * 0.5 else None)
        weights.append(e - s)
    keep = [i for i, v in enumerate(emb) if v is not None]
    label = cluster(np.array([emb[i] for i in keep]), [weights[i] for i in keep], a.threshold) if keep else {}
    unit_voice = {keep[k]: v for k, v in label.items()}
    # order voices by first appearance -> S1, S2 …
    first = {}
    for i in sorted(unit_voice):
        first.setdefault(unit_voice[i], us[i][0])
    rename = {v: f"S{n + 1}" for n, v in enumerate(sorted(first, key=first.get))}
    unit_spk = [(us[i][0], us[i][1], rename[unit_voice[i]]) for i in sorted(unit_voice)]

    def voice_at(s, e):
        overlap = defaultdict(float)
        for us_, ue, spk in unit_spk:
            o = min(e, ue) - max(s, us_)
            if o > 0:
                overlap[spk] += o
        return max(overlap, key=overlap.get) if overlap else None

    seg_spk = [voice_at(s["start"], s["end"]) for s in segs]
    out_segments = [{"start": round(s, 3), "end": round(e, 3), "speaker": spk} for s, e, spk in unit_spk]
    voices = sorted(set(rename.values()), key=lambda v: int(v[1:]))
    votes, why, host = name_votes(segs, seg_spk, voices, hints, metadata_text(a.audio))
    # greedy unique assignment by strongest evidence
    pairs = sorted(((w, v, n) for v in votes for n, w in votes[v].items()), reverse=True)
    names, used = {}, set()
    for w, v, n in pairs:
        if v not in names and n not in used and w >= 1:
            names[v] = n
            used.add(n)
    speakers = []
    for v in voices:
        mine = np.concatenate([wav[int(s * SR) : int(e * SR)] for s, e, spk in unit_spk if spk == v][:40] or [np.zeros(1, np.float32)])
        hz = pitch_hz(mine)
        speakers.append(
            {
                "id": v,
                "name": names.get(v),
                "evidence": why[v].get(names.get(v), [])[:3] if names.get(v) else [],
                "seconds": round(sum(e - s for s, e, spk in unit_spk if spk == v), 1),
                "pitchHz": round(hz) if hz else None,
                "voice": None if not hz else ("lower voice" if hz < 160 else "higher voice"),
                "host": v == host and len(voices) > 1,
            }
        )
    tmp = a.out + ".tmp"
    json.dump({"speakers": speakers, "segments": out_segments}, open(tmp, "w", encoding="utf-8"), ensure_ascii=False)
    os.replace(tmp, a.out)
    print("done", [(s["id"], s["name"]) for s in speakers], flush=True)


if __name__ == "__main__":
    main()

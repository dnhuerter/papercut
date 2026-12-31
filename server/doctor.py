"""Read-only readiness checks. No recordings, downloads, test writes or running service needed."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import audio
import links
import meaning_model
import state_store
import voice
import whisper_speed
from files import ROOT, DamagedFile
from whisper_setup import whisper_setup


def packages(python: str, *names: str) -> str:
    """Import in the worker's interpreter, without user-site packages or bytecode."""
    try:
        proc = subprocess.run([python, "-BI", "-c", "import " + ", ".join(names)], timeout=45, capture_output=True, text=True)
    except (OSError, subprocess.TimeoutExpired) as exc:
        return type(exc).__name__
    if proc.returncode:
        return (proc.stderr.strip().splitlines() or ["worker stopped"])[-1][:120]
    return ""


def resources(paths) -> str:
    missing = [p.name for p in paths if not p.is_file() or not p.stat().st_size]
    return "missing " + ", ".join(missing) if missing else ""


def library() -> str:
    try:
        state_store.read(False)
    except (OSError, DamagedFile) as exc:
        return str(exc)
    return ""


def checks():
    yield "Editor", resources([ROOT / "app/index.html"])
    yield "Scripts", library()
    setup = whisper_setup()
    yield "Audio", "" if audio.ffmpeg() else "missing ffmpeg"
    yield "Link import", "" if links.downloader() else "missing yt-dlp"
    yield "YouTube", "" if links.runs_javascript() else "missing Deno, some videos will fail"
    if not setup:
        yield "Workers", "missing Python environment"
        return
    py = setup["python"]
    model = Path(setup["models"] or ROOT / "models") / (setup["model"] + ".pt")
    yield "Whisper CPU", resources([model]) or packages(py, "whisper", "torch")
    if whisper_speed.has_apple_chip():
        gpu = whisper_speed.GPU_MODELS
        models = [m for m in gpu.glob("*/config.json") if any(m.parent.glob("weights.*"))]
        yield "Whisper GPU", packages(str(whisper_speed.GPU_PYTHON), "mlx_whisper") if models else "missing GPU weights"
    yield "Pause detection", resources([whisper_speed.VOICE_MODEL]) or packages(py, "onnxruntime")
    yield "Speakers", packages(py, "resemblyzer", "webrtcvad", "scipy")
    yield "Meaning", resources(meaning_model.FOLDER / file for file in meaning_model.FILES) or packages(py, "onnxruntime", "tokenizers")
    yield (
        "Table read",
        resources(voice.FOLDER / file for file in ("model.safetensors", "kartoffel_tinyvoca_v6.py")) or packages(py, "torch", "safetensors"),
    )
    english = ("config.json", "tokenizer.json", "model.q8.gguf", "voices/harper.safetensors", "voices/russell.safetensors")
    yield "English voices", resources(voice.ENGLISH_FOLDER / file for file in english) or packages(py, "ptts")
    yield "AAF export", packages(py, "aaf2")


def main():
    failed = False
    try:
        for name, reason in checks():
            print(f"{'FAIL' if reason else 'OK  '}  {name:<18} {reason}", flush=True)
            failed |= bool(reason)
    except (OSError, DamagedFile) as exc:
        print("FAIL  Setup", exc)
        failed = True
    sys.exit(int(failed))


if __name__ == "__main__":
    main()

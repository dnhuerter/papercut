"""Fast or accurate: which Whisper model runs where, from what this computer has and what the user chose."""

from __future__ import annotations

import os
import platform
import sys
from pathlib import Path

from files import CONFIG, ROOT, config, write_json
from whisper_setup import whisper_setup

WORKER = ROOT / "server" / "whisper_worker.py"
# Whisper for the graphics chip of Macs with Apple silicon, from get_whisper_extras.sh
GPU_PYTHON = ROOT / ".venv-gpu" / "bin" / "python"
GPU_MODELS = ROOT / "models" / "whisper-gpu"
VOICE_MODEL = ROOT / "models" / "silero-vad-6.0.onnx"  # finds the long pauses, see speech.py

# Best first: where it runs, the model, and the memory in GB a computer needs for it.
# The first one that is there is used, the next ones step in when it fails.
# Not large-v3: in a recording of 2.5 hours it took three times as long as turbo and got stuck in loops.
CHOICES = {
    "accurate": [("gpu", "large-v3-turbo", 16), ("gpu", "small", 0), ("cpu", "small", 0)],
    "fast": [("gpu", "small", 0), ("cpu", "small", 0)],
}


def has_apple_chip() -> bool:
    return sys.platform == "darwin" and platform.machine() == "arm64"


def memory_gb() -> float:
    return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 1024**3


def chosen_speed() -> str:
    speed = config().get("speed")
    return speed if speed in CHOICES else "accurate"


def choose_speed(speed: str) -> None:
    write_json(CONFIG, {**config(), "speed": speed})


def available(speed: str) -> list[tuple[str, str]]:
    """Where and with which model this computer can transcribe, best first."""
    own = config().get("model")  # set by hand in data/config.json: comes before fast and accurate
    choices = [("gpu", own, 0), ("cpu", own, 0)] if own else CHOICES[speed]
    memory = memory_gb()
    return [(where, model) for where, model, needs in choices if memory >= needs and _is_there(where, model)]


def _is_there(where: str, model: str) -> bool:
    if where == "cpu":
        return whisper_setup() is not None
    return has_apple_chip() and GPU_PYTHON.exists() and (GPU_MODELS / model / "config.json").is_file()


def commands(recording: Path, out: Path) -> list[list[str]]:
    """What transcribes a recording here, best first."""
    worker = [str(WORKER), str(recording), str(out)]
    if VOICE_MODEL.is_file():
        worker += ["--voice-model", str(VOICE_MODEL)]
    return [_command(where, model, worker) for where, model in available(chosen_speed())]


def _command(where: str, model: str, worker: list[str]) -> list[str]:
    if where == "gpu":
        return [str(GPU_PYTHON), *worker, "--gpu-model", str(GPU_MODELS / model)]
    setup = whisper_setup()
    folder = ["--models-dir", setup["models"]] if setup["models"] else []
    return [setup["python"], *worker, "--model", model, *folder]


def status() -> dict:
    """For the app: the chosen speed and what each one means on this computer."""
    first = {speed: next(iter(available(speed)), None) for speed in CHOICES}
    return {"chosen": chosen_speed(), "models": {speed: {"model": c[1], "gpu": c[0] == "gpu"} for speed, c in first.items() if c}}


def main() -> None:
    """Prints the models for the graphics chip that suit this computer, for get_whisper_extras.sh."""
    memory = memory_gb()
    print(*dict.fromkeys(next(m for where, m, needs in choices if where == "gpu" and memory >= needs) for choices in CHOICES.values()))


if __name__ == "__main__":
    main()

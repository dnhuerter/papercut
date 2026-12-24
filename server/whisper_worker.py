"""Transcribe one recording with Whisper, word timestamps, Whisper JSON output.

On the processor, with a Python that has openai-whisper (the setup script creates one in .venv):
    <python> server/whisper_worker.py <audio> <out.json> [--model small] [--models-dir DIR] [--language de]
On the graphics chip of a Mac, with a Python that has mlx-whisper (.venv-gpu, from get_gpu_whisper.sh):
    <python> server/whisper_worker.py <audio> <out.json> --gpu-model DIR [--language de]
"""

import argparse
import json
import os
import sys
import tempfile
from pathlib import Path

p = argparse.ArgumentParser()
p.add_argument("audio")
p.add_argument("out")
p.add_argument("--model", default="small")
p.add_argument("--models-dir", default=None)
p.add_argument("--language", default=None)
p.add_argument("--gpu-model", default=None)
a = p.parse_args()

# Whisper decodes audio through an `ffmpeg` binary. Use one from PATH, Homebrew, or imageio-ffmpeg.
bin_dir = Path(tempfile.gettempdir()) / "scripttopod-ffmpeg"
bin_dir.mkdir(exist_ok=True)
link = bin_dir / "ffmpeg"
have = any((Path(d) / "ffmpeg").exists() for d in os.environ.get("PATH", "").split(os.pathsep) + ["/opt/homebrew/bin", "/usr/local/bin"])
if not have and not link.exists():
    try:
        import imageio_ffmpeg

        link.symlink_to(imageio_ffmpeg.get_ffmpeg_exe())
    except Exception as e:  # noqa: BLE001
        sys.exit(f"No ffmpeg found (install with: brew install ffmpeg): {e}")
os.environ["PATH"] = os.pathsep.join([str(bin_dir), "/opt/homebrew/bin", "/usr/local/bin", os.environ.get("PATH", "")])

# python.org Pythons ship without CA certificates. Verify downloads against certifi's bundle
# (verification stays on).
try:
    import certifi

    os.environ.setdefault("SSL_CERT_FILE", certifi.where())
except ImportError:
    pass


def on_gpu() -> dict:
    import mlx_whisper

    print(f"graphics chip, model {Path(a.gpu_model).name}", flush=True)
    return mlx_whisper.transcribe(a.audio, path_or_hf_repo=a.gpu_model, language=a.language, word_timestamps=True, verbose=False)


def on_cpu() -> dict:
    import whisper

    # Prefer a model already on disk: the requested one, else any other local one (small first).
    model_file = None
    if a.models_dir and Path(a.models_dir).is_dir():
        local = {f.stem: f for f in Path(a.models_dir).glob("*.pt")}
        for name in [a.model, "small", "medium", "base", "large-v3", *sorted(local)]:
            if name in local:
                model_file = local[name]
                break
    if model_file:
        print(f"using local model {model_file.name}", flush=True)
        model = whisper.load_model(str(model_file), device="cpu")
    else:
        print(f"downloading model {a.model}", flush=True)
        model = whisper.load_model(a.model, device="cpu", download_root=a.models_dir)
    print("model loaded", flush=True)
    return model.transcribe(a.audio, language=a.language, task="transcribe", word_timestamps=True, fp16=False, verbose=False)


result = on_gpu() if a.gpu_model else on_cpu()
tmp = a.out + ".tmp"
with open(tmp, "w", encoding="utf-8") as f:
    json.dump(result, f, ensure_ascii=False)
os.replace(tmp, a.out)
print("done", flush=True)

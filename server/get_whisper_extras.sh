#!/bin/sh
# What makes Whisper better and faster, once:
# - Silero's voice detector (MIT, 2 MB), so Whisper can leave out long pauses.
# - On Macs with Apple silicon, Whisper for the graphics chip: mlx-whisper in its own environment .venv-gpu,
#   and the models that suit this Mac in models/whisper-gpu (up to 5 GB, converted by mlx-community, MIT).
set -e
cd "$(dirname "$0")/.."

VOICE=models/silero-vad-6.0.onnx
mkdir -p models/whisper-gpu
if [ ! -f "$VOICE" ]; then
  curl --fail --location --output "$VOICE.part" https://raw.githubusercontent.com/snakers4/silero-vad/v6.0/src/silero_vad/data/silero_vad.onnx
  mv "$VOICE.part" "$VOICE"
fi

if [ "$(uname -s) $(uname -m)" != "Darwin arm64" ]; then
  echo "No Apple silicon here: Whisper runs on the processor."
  exit 0
fi
[ -d .venv-gpu ] || "${PYTHON:-python3}" -m venv .venv-gpu
PY=.venv-gpu/bin/python
$PY -m pip install --upgrade pip
$PY -m pip install mlx numba numpy scipy tqdm more-itertools tiktoken huggingface_hub onnxruntime imageio-ffmpeg certifi
$PY -m pip install --no-deps mlx-whisper==0.4.3 # it asks for PyTorch, which only its converter needs

# A model gets its name only when it is complete.
get() {
  TO="models/whisper-gpu/$1"
  [ -d "$TO" ] && return
  echo "== Downloading the Whisper model '$1'"
  SSL_CERT_FILE="$($PY -m certifi)" $PY -c "import sys; from huggingface_hub import snapshot_download as get
get(sys.argv[1], revision=sys.argv[2], local_dir=sys.argv[3], allow_patterns=['config.json', 'weights.*'])" "mlx-community/$2" "$3" "$TO.part"
  mv "$TO.part" "$TO"
}

for MODEL in $($PY server/whisper_speed.py); do
  case "$MODEL" in
    small) get small whisper-small-mlx 45f3915923c7a79a5a5b5a7d909d39aeb0e5630e ;;
    large-v3-turbo) get large-v3-turbo whisper-large-v3-turbo a4aaeec0636e6fef84abdcbe3544cb2bf7e9f6fb ;;
    large-v3) get large-v3 whisper-large-v3-mlx 49e6aa286ad60c14352c404340ded53710378a11 ;;
  esac
done

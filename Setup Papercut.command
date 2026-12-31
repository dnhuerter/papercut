#!/bin/zsh
# One-time setup: builds the app and installs local transcription (Whisper) into ./.venv.
# Double-click it, or run it in Terminal. Needs Python 3.10+; Node.js only to build the app.
cd "${0:A:h}" || exit 1
set -e

if command -v npm >/dev/null 2>&1; then
  echo "== Building the app"
  npm install
  npm run build
elif [ ! -f app/index.html ]; then
  echo "Node.js is missing. Install it from https://nodejs.org, then run this again." && exit 1
fi

PY=${PYTHON:-python3}
echo "== Creating .venv with $($PY --version)"
[ -d .venv ] || $PY -m venv .venv
.venv/bin/python -m pip install --upgrade pip
.venv/bin/python -m pip install openai-whisper imageio-ffmpeg certifi pyaaf2
# Websites change often, so the download for links is always brought up to date.
# Deno comes with it, because YouTube needs a program that runs JavaScript.
.venv/bin/python -m pip install --upgrade "yt-dlp[default,deno]"

echo "== Speaker recognition"
.venv/bin/python -m pip install librosa scipy webrtcvad-wheels
.venv/bin/python -m pip install --no-deps resemblyzer  # it asks for a webrtcvad that needs a compiler

echo "== Downloading the Whisper model 'small' into ./models"
mkdir -p models
SSL_CERT_FILE="$(.venv/bin/python -m certifi)" .venv/bin/python -c "import whisper; whisper.load_model('small', download_root='models')"

echo "== Search by meaning"
.venv/bin/python -m pip install onnxruntime "tokenizers<1"  # version 1 needs Python 3.11
./server/get_meaning_model.sh

echo "== AI voices for the table read"
.venv/bin/python -m pip install safetensors ptts==0.10.2
./server/get_voice.sh
./server/get_english_voice.sh

echo "== Whisper without long pauses, and for the graphics chip of Macs with Apple silicon"
PYTHON="$PY" ./server/get_whisper_extras.sh

echo "== The Mac app"
if xcrun --find swiftc >/dev/null 2>&1; then
  ./mac/build.sh
else
  echo "Skipped: it needs Apple's command line tools (xcode-select --install), then run mac/build.sh."
fi

echo "Done. Start Papercut with Papercut.app, or in the browser with 'Start Papercut.command'."

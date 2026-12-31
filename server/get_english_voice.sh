#!/bin/sh
# Downloads the English AI voices for the table read into models/ (about 65 MB, once).
# Phonon 31M by Gradium with its voices Harper and Russell, Apache-2.0, one fixed version each.
set -e
FROM=https://huggingface.co/gradium
MODEL=$FROM/phonon-31m-en/resolve/a924866d9e6e2ad91fc3c797d3ef28587f021026
VOICES=$FROM/phonon-voices/resolve/6eb682034a8b7ddf8b0cc14664975b93f1bcb403/voices
TO="$(dirname "$0")/../models/phonon-31m-en"
[ -d "$TO" ] && exit 0

get() {
  curl --fail --silent --show-error --location --create-dirs --output "$TO.part/$2" "$1"
}

echo "Downloading the English AI voices"
for FILE in config.json tokenizer.json model.q8.gguf; do get "$MODEL/$FILE" "$FILE"; done
get "$VOICES/4SZHfMpw-p46Ywgs.safetensors" voices/harper.safetensors
get "$VOICES/_6Aslh2DxfmnRLmP.safetensors" voices/russell.safetensors
mv "$TO.part" "$TO" # it gets its name only when it is complete

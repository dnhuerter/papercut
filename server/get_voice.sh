#!/bin/sh
# Downloads the AI voice for the table read into models/ (about 60 MB, once).
# Kartoffel-TinyVoca-Small v0.6 by SebastianBodza, CC-BY-4.0, one fixed version with its own code.
set -e
FROM=https://huggingface.co/SebastianBodza/Kartoffel-TinyVoca-Small/resolve/8999dbabae6f518ec075b91fc05e408ffce8c69a
TO="$(dirname "$0")/../models/kartoffel-tinyvoca-0.6"
[ -d "$TO" ] && exit 0

mkdir -p "$TO.part"
get() {
  for FILE in "$@"; do
    curl --fail --silent --show-error --location --create-dirs --output "$TO.part/$FILE" "$FROM/$FILE"
  done
}

echo "Downloading the AI voice"
get config.json model.safetensors kartoffel_tinyvoca_v4.py kartoffel_tinyvoca_v6.py
for FILE in __init__ config text; do get "src/tiny_voca/$FILE.py"; done
for FILE in __init__ convert engine g2p homographs morphology normalize sentence symbols tables; do get "src/dizione/$FILE.py"; done
for FILE in case_lexicon.tsv g2p.json g2p.npz lexicon.json lexicon.tsv; do get "src/dizione/built/$FILE"; done
for FILE in abbreviations chat endings exceptions function_words letters phrases units; do get "src/dizione/data/$FILE.txt"; done
mv "$TO.part" "$TO" # it gets its name only when it is complete

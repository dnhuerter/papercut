#!/bin/sh
# Downloads the language model for the search by meaning into models/ (about 130 MB, once).
# paraphrase-multilingual-MiniLM-L12-v2 by sentence-transformers, Apache-2.0, one fixed version.
set -e
NAME=paraphrase-multilingual-MiniLM-L12-v2
FROM=https://huggingface.co/sentence-transformers/$NAME/resolve/e8f8c211226b894fcb81acc59f3b34ba3efd5f42
TO="$(dirname "$0")/../models/$NAME"

# A file gets its name only when it is complete.
get() {
  [ -f "$TO/$2" ] && return
  curl --fail --location --output "$TO/$2.part" "$FROM/$1"
  mv "$TO/$2.part" "$TO/$2"
}

case "$(uname -m)" in
  arm64) KIND=qint8_arm64 ;; # Apple silicon
  *) KIND=quint8_avx2 ;;
esac

mkdir -p "$TO"
get tokenizer.json tokenizer.json
get "onnx/model_$KIND.onnx" model.onnx

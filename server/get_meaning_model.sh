#!/bin/sh
# Downloads the language model for the search by meaning into models/ (about 135 MB, once).
# multilingual-e5-small by Microsoft, MIT license.
set -e
FROM=https://huggingface.co/intfloat/multilingual-e5-small/resolve/main/onnx
TO="$(dirname "$0")/../models/multilingual-e5-small"

# A file gets its name only when it is complete.
get() {
  [ -f "$TO/$2" ] && return
  curl --fail --location --output "$TO/$2.part" "$FROM/$1"
  mv "$TO/$2.part" "$TO/$2"
}

mkdir -p "$TO"
get tokenizer.json tokenizer.json
get model_qint8_avx512_vnni.onnx model.onnx

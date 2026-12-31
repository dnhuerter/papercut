# Credits

## Fonts

Schibsted Grotesk, under the SIL Open Font License, via Fontsource.

## Logo

The letters "pc" set in Inter in red on a black square (`src/icons.ts`, `assets/logo.svg`).
The icon of the Mac app has the same letters in cream on red (`assets/app-icon.svg`).

## Picture on the start screen

The scissors (`src/pictures/scissors.webp`) are an own 3D model, built and rendered for Papercut with [Blender](https://www.blender.org).

## Transcription

[Whisper](https://github.com/openai/whisper) (MIT) writes the transcripts, on the graphics chip through
[mlx-whisper](https://github.com/ml-explore/mlx-examples) (MIT). [Silero VAD](https://github.com/snakers4/silero-vad) (MIT) finds the
long pauses. The setup script downloads the models; they are not part of this repository.

## Speaker recognition

[Resemblyzer](https://github.com/resemble-ai/Resemblyzer) (Apache-2.0) makes the voice fingerprints; its model is part of the package.

## Search by meaning

[paraphrase-multilingual-MiniLM-L12-v2](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2)
(Apache-2.0) turns passages into numbers;
[ONNX Runtime](https://github.com/microsoft/onnxruntime) (MIT) and [tokenizers](https://github.com/huggingface/tokenizers)
(Apache-2.0) run it. The setup script downloads the model; it is not part of this repository.

## AI voice

[Kartoffel-TinyVoca-Small](https://huggingface.co/SebastianBodza/Kartoffel-TinyVoca-Small) v0.6 by SebastianBodza
([CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/)) reads the host lines, unchanged. It brings the pronunciation
package dizione (Apache-2.0). The setup script downloads it; it is not part of this repository.

[Phonon 31M](https://huggingface.co/gradium/phonon-31m-en) by Gradium with its voices Harper and Russell (Apache-2.0) reads
English host lines, run by [ptts](https://github.com/gradium-ai/xn-ptts) (MIT or Apache-2.0). It builds on Kyutai's Pocket TTS.
The setup script downloads both; they are not part of this repository.

## Libraries for the audio export

[pyaaf2](https://github.com/markreidvfx/pyaaf2) (MIT) writes the AAF. ffmpeg converts recordings to 48 kHz WAV.

## Program for the import from links

[yt-dlp](https://github.com/yt-dlp/yt-dlp) (Unlicense) downloads the sound. The setup script installs it; it is not part of
this repository.

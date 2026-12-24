# Credits

## Pictures in `assets/scans/` (kept local)

The panel headers show black-and-white photos and scans with flat pink dabs. The files live in
`assets/scans/` and are **not part of the repository**; the screenshots in `docs/` show them.
Without them, the picture blocks simply disappear.

| File | Shown on |
| --- | --- |
| `assets/scans/bw-1.png` | recordings overview |
| `assets/scans/bw-2.png` … `bw-5.png` | folders and transcript search (each folder keeps one picture) |

To use your own, drop PNG or JPG files with these names into `assets/scans/` (2246 × 1210 works best).

## Fonts

Inter, Instrument Serif and IBM Plex Mono, all under the SIL Open Font License, via Fontsource.

## Logo

The letters "sp" set in Inter on a blue square (`src/tiles.ts`, `assets/logo.svg`).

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

## Libraries for the audio export

[pyaaf2](https://github.com/markreidvfx/pyaaf2) (MIT) writes the AAF. ffmpeg converts recordings to 48 kHz WAV.

## Program for the import from links

[yt-dlp](https://github.com/yt-dlp/yt-dlp) (Unlicense) downloads the sound. The setup script installs it; it is not part of
this repository.

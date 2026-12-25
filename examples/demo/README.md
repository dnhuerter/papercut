# Example episode: Signal & Noise

A short, fictional English episode for trying Papercut. The voices are synthetic.

- `signal-and-noise-ep1.md` and `.docx`: the script. Import either one while Papercut is running
  (from `Start Papercut.command`). Lines like `[[audio: examples/demo/audio/Voxpop_Market.wav @ 0.35-5.42]]`
  become audio pills, coloured by speaker.
- `audio/`: two recordings (an interview with two voices, a vox pop with two more) and their transcripts
  with speakers. Word timings are estimated, not measured.
- `make_demo_audio.py`: rebuilds the recordings, with macOS `say` voices if available, otherwise `espeak-ng`.

The `[[audio: path @ start-end]]` mark works in any imported script. Paths can be absolute or relative
to the app's folder; times are seconds or `mm:ss`.

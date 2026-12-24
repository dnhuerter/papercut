# Roadmap

Status: December 2026. Order reflects priority.

## Done
- Script editor: import DOCX/MD/TXT/HTML, page view, outline, comments, folders, word count, running time.
- Recordings panel: folder browser, projects, waveform overview, chapters, markers, transcript with playback.
- Local transcription with Whisper, single file or a whole folder as an overnight queue.
- Transcription on the graphics chip of Macs with Apple silicon, fast or accurate, without long pauses.
- Search what was said across all transcripts of a folder.
- Live selection on the waveform, resizable split view, breadcrumbs back to every folder.
- Clips in the script: drag passages or whole files in, play, cut words, adjust both edges of a cut with preview.
- Writing around clips: the cursor beside, between and inside them, and clips are never overwritten by typing.
- Speakers told apart and named after the transcription, easy to correct, names follow into clips.
- Rough cut for the audio editor: AAF with embedded recordings, one WAV per track, a mix WAV and a
  cut list. Checks for passages used twice, duplicate recordings and drift.
- Writing like in Word: A4 pages with clean breaks, page breaks by hand, tabs, printing and PDF.
- Search by meaning: find a moment by what it means, also across languages, locally.
- Who speaks each line of a script, host or recording: from labels, look, transcripts and style, with one-click correction.
- Import from public media links: paste a link in a folder, get the audio and its transcript.

## Next
Every step is its own pull request against `main`, with browser or unit tests, and follows the
rules in [CLAUDE.md](CLAUDE.md).

1. **Field test with a real episode.** Script, recordings, local transcription, clips, listening,
   export. Note everything that gets in the way.

## Later
- **Table read with an AI voice.** Hear the whole script before the host lines are recorded:
  speak the host lines that the script marks as such with a placeholder voice, and play
  them in order with the clips from the interviews. Always labelled as an AI voice, cached.
  - Voice: [Kartoffel-TinyVoca](https://huggingface.co/SebastianBodza/Kartoffel-TinyVoca-Small) v0.6
    (German, 67 MB, voices `m22` and `f01`), running locally.
  - Optional download: besides the model only `safetensors` (0.5 MB), as PyTorch already comes with
    Whisper. CC-BY-4.0, so CREDITS.md has to name it.
  - English names need a pronunciation list ("Signal and Noise" is misread as written). Measure the
    speed on a Mac first.
- **Use transcripts that already exist.** Before transcribing, look for finished transcripts in the
  project folders, then for avmapper files, or check whether avmapper is installed and use it.
- Automatic loudness levelling.
- Two monitors: detach the recordings browser into its own window, so recordings sit on one
  screen and the script on the other (both stay in sync: drag clips across, playhead, selection).
- Projects on disk: a project is a real folder with scripts, recordings, sounds and exports.
- Script cues: link `[SFX: …]` or `[Music: …]` to sounds automatically.
- Suggesting mode for script feedback.
- Turn a line that was found in a recording into its clip with one click.
- Cloud folders (Google Drive, Dropbox) last.

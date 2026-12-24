# Roadmap

Status: December 2026. Order reflects priority.

## Done
- Script editor: import DOCX/MD/TXT/HTML, page view, outline, comments, folders, word count, running time.
- Recordings panel: folder browser, projects, waveform overview, chapters, markers, transcript with playback.
- Local transcription with Whisper, single file or a whole folder as an overnight queue.
- Search what was said across all transcripts of a folder.
- Live selection on the waveform, resizable split view, breadcrumbs back to every folder.
- Clips in the script: drag passages or whole files in, play, cut words, adjust both edges of a cut with preview.
- Writing around clips: the cursor beside, between and inside them, and clips are never overwritten by typing.
- Speakers told apart and named after the transcription, easy to correct, names follow into clips.
- Rough cut for the audio editor: AAF with embedded recordings, one WAV per track, a mix WAV and a
  cut list. Checks for passages used twice, duplicate recordings and drift.
- Import from public media links: paste a link in a folder, get the audio and its transcript.

## Next
Every step is its own pull request against `main`, with browser or unit tests, and follows the
rules in [CLAUDE.md](CLAUDE.md). The first two steps touch different modules, so they can be
built side by side. The field test with a real episode is postponed until these are in.

### Side by side
1. **Semantic search.** Find a moment by what it means, not only by its words, also across
   languages. It extends the queue and the setup, like the speakers do.
   *Where: a new server module next to `server/transcripts.py`, `src/recordings/search.ts`.*
2. **Writing like in Word.** Clean page and line breaks for long scripts, and word-processor
   behaviour that feels natural: paragraphs, lists, tabs, page view, keyboard habits. After the
   clips, because both change how the caret moves.
   *Where: `src/script/editor.ts`, `page.ts`, `formats.ts`.*

### Then
3. **Field test with a real episode.** Script, recordings, local transcription, clips, listening,
   export. Note everything that gets in the way.

## Later
- **AI voice for host lines.** Speak missing lines locally with Qwen3-TTS (Apache-2.0), cached,
  always labelled as an AI voice. Optional download package.
- Automatic loudness levelling.
- Two monitors: detach the recordings browser into its own window, so recordings sit on one
  screen and the script on the other (both stay in sync: drag clips across, playhead, selection).
- Projects on disk: a project is a real folder with scripts, recordings, sounds and exports.
- Script cues: link `[SFX: …]` or `[Music: …]` to sounds automatically.
- Suggesting mode for script feedback.
- Matching script quotes against existing recordings.
- Cloud folders (Google Drive, Dropbox) last.

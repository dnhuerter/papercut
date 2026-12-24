# Roadmap

Status: December 2026. Order reflects priority.

## Done
- Script editor: import DOCX/MD/TXT/HTML, page view, outline, comments, folders, word count, running time.
- Recordings panel: folder browser, projects, waveform overview, chapters, markers, transcript with playback.
- Local transcription with Whisper, single file or a whole folder as an overnight queue.
- Search what was said across all transcripts of a folder.
- Live selection on the waveform, resizable split view, breadcrumbs back to every folder.
- Clips in the script: drag passages or whole files in, play, cut words, adjust both edges of a cut with preview.
- Rough cut for the audio editor: AAF with embedded recordings, one WAV per track, a mix WAV and a
  cut list. Checks for passages used twice, duplicate recordings and drift.

## Next
Every step is its own pull request against `main`, with browser or unit tests, and follows the
rules in [CLAUDE.md](CLAUDE.md). Steps in the same round touch different modules, so they can be
built side by side. The field test with a real episode is postponed until these are in.

### Round 1 (side by side)
1. **Clip and audio code, rebuilt, with smoother clips.** One step, because both change the same
   files. First write down the behaviour and add the missing tests, then split
   `src/script/pill.ts` (drawing, word selection, edge drag, cut panel) and `src/audio.ts`, then
   make writing around clips effortless: caret before and after a clip, Enter, Backspace, new
   paragraphs, selecting across clips. Ends with the lint exceptions for both files removed.
   *Where: `src/script/clip.ts`, `pill.ts`, `playback.ts`, `src/audio.ts`.*
2. **Speaker names.** Group voices automatically after transcription and name them from file
   metadata, the script's roles (`MOD:`, `Host:` …) and the conversation ("I'm …", "Thanks, …").
   Names show in clips and are easy to correct. Starts by splitting `name_votes`.
   *Where: `server/speakers_worker.py`, `server/transcription.py` (queue), `src/speakers.ts`,
   `src/recordings/transcript.ts`.*
3. **Import from public media links.** Paste a link, get the audio and its transcript.
   *Where: a new server module, one route in `server/scripttopod.py`,
   `src/recordings/folder.ts`.*

### Round 2 (side by side)
4. **Semantic search.** Find a moment by what it means, not only by its words, also across
   languages. After speaker names, because both extend the queue and the setup.
   *Where: a new server module next to `server/transcripts.py`, `src/recordings/search.ts`.*
5. **Writing like in Word.** Clean page and line breaks for long scripts, and word-processor
   behaviour that feels natural: paragraphs, lists, tabs, page view, keyboard habits. After the
   clips, because both change how the caret moves.
   *Where: `src/script/editor.ts`, `page.ts`, `formats.ts`.*

### Then
6. **Field test with a real episode.** Script, recordings, local transcription, clips, listening,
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

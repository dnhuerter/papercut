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
- Table read: the host lines with a local AI voice (German), in order with the clips.
- Import from Word with fonts and sizes, tables, pictures, headers and footers.
- Export as a Word document, with every clip as a marked quote.
- Import from public media links: paste a link in a folder, get the audio and its transcript.

## Next
Every step is its own pull request against `main`, with browser or unit tests, and follows the
rules in [CLAUDE.md](CLAUDE.md).

1. **Field test with a real episode.** Script, recordings, local transcription, clips, listening,
   export. Note everything that gets in the way.

2. **Try the Word export in Word, Pages and Google Docs** with a real script. So far it is checked with LibreOffice
   and against the rules of the file format.
3. **The rest of the import from Word.** Comments, suggested changes, hanging indents, line spacing,
   superscript and subscript, small caps, bold and italics that come from a style, letters and first numbers in
   numbered lists. Table rows higher than a page.

## Later
- **Keep the original Word file.** Export writes only the changed paragraphs back into the file that was
  imported, so everything the app does not know stays as it was.
- Edit headers and footers in the app.
- **Use transcripts that already exist.** Before transcribing, look for finished transcripts in the
  project folders, then for avmapper files, or check whether avmapper is installed and use it.
- Automatic loudness levelling.
- Two monitors: detach the recordings browser into its own window, so recordings sit on one
  screen and the script on the other (both stay in sync: drag clips across, playhead, selection).
- Projects on disk: a project is a real folder with scripts, recordings, sounds and exports.
- Script cues: link `[SFX: …]` or `[Music: …]` to sounds automatically.
- Suggesting mode for script feedback.
- Table read: play a quote without a clip from the recording it was found in.
- Turn a line that was found in a recording into its clip with one click.
- Cloud folders (Google Drive, Dropbox) last.

# Papercut

**Turn a script into a podcast you can listen to, before you ever go into the studio.**

Papercut is a small, local, text-first audio editor. Write or import your script, pull
passages from your raw recordings into it as playable clips, and listen to the episode as a
rough cut. It edits audio by editing text, in the spirit of tools like Descript, but it is
deliberately light: one window, your files stay on your disk, and transcription runs on your
own machine.

![The start screen: "Your script. Out loud." beside a large pair of open scissors on red](docs/0-start.jpg)

Try it with the fictional example episode in [`examples/demo`](examples/demo/README.md).

## Who it is for

Podcast and radio makers who start from a script. A typical episode has a host's lines and
original sound (interviews, field recordings, sound effects). Papercut lets you place that
sound right inside the script, hear how it flows, and fix the order and the cuts in text,
long before the real mix.

## What it can do today

**Script editor**
- A start screen with every way in once: import a file, choose your recordings, or begin with a blank page.
- Import `.docx`, `.md`, `.txt` and `.html`. Headings, bold, lists, tables and pictures are kept,
  from Word also fonts and sizes, colours, highlighting, alignment, indents, headers and footers.
- **Who speaks**: the margin shows for every line whether the host says it or someone in a recording. It
  goes by labels ("MOD:", "O-Ton Jonas:", "Maya Off:"), names, colour, bold and side, by the transcripts of
  the open folder, and last by the style of the words. Guesses have a question mark, one click corrects them,
  the reason is in the tooltip.
- A4 pages like in a word processor: no line is cut, headings stay with their text, and no single
  line stands alone. ⌘Enter starts a new page. In a narrow window
  the pages get smaller, with the same breaks.
- Print or save as PDF (⌘P) with the same pages as on screen.
- Tab and ⇧Tab in text and lists. Page breaks and tabs from Word files are kept.
- **Contents beside the page**: the headings stand left of the page, the chapter in view is bright, a click goes there. Without
  room beside the page they shrink to short lines, and the pointer brings the titles back.
- Comments, folders, word count and an estimated running time (150 words per minute).
- A dark look, and a light one on paper (the half-filled circle at the top right). Prints and PDFs are always on white.
- A collapsible formatting bar (⌥⌘F) and export as `.txt`.
- **Export as a Word document** (`.docx`) with fonts, colours, lists, tables, pictures, headers, footers, page breaks
  and comments. Every clip is in it as a marked block: who speaks, the words, the recording and the times. A short
  clip in the middle of a sentence stays in its line.
- **A new document that looks like the old one**: for a script that came from Word, the export takes over styles, footnotes,
  tracked changes, sections, headers and page settings from the imported file. Only what you changed is different. The
  imported file itself is never touched.

- **Addresses are links**: a web or mail address in the script is a link as soon as it is written, also in scripts you already
  have. A click opens it in the browser. To change it, hold Option (Alt) while you click. In the Word document it is a link, too.
- **Table read**: hear the script before anything is recorded. A local AI voice reads the host lines, German and English, the clips
  play in between. Unconfirmed lines are skipped. The speaker button lists uncertain roles, clips to check and quotes missing a clip.
- **One click plays the script**: click in the margin beside a line to hear it from there, and once more to stop.
  Space then goes on and stops, too. In text, double-tap Space to start or stop. A single Space still types a space. Play starts at the cursor, including inside clips.
- Select paragraphs and use the voice menu beside Play. Their voices are saved in the script and shown in the margin.
- Pinch on the script to zoom. Comments move with the text. Enter saves a comment or reply, Shift+Enter adds a line.
- Double-click a script or project name to rename it. A project name is local to Papercut. Its folder stays in place.
- Script playback targets −16 LUFS for each decoded piece (up to 30 seconds for clips), with gain and sample peak limits.
  Recordings, exports and the recording browser keep the original levels.

**Recordings**
- A recordings panel slides in on the right at half the screen (⌘J, or hover the right edge).
- Browse any folder of audio, with the path above the list. Pin folders as projects, or open single audio files.
- **Import from link**: paste a public link (podcast episode or feed, video page, audio file). The
  sound lands in the open folder and its transcript follows. Only use recordings you may use.
- **Quotes with a link get their clip by themselves**: put a public link next to a quote that is written out in the script,
  as a hyperlink or as an address, in its line or right above or below it. Papercut downloads the recording in the background,
  transcribes it and finds the words. The clip takes the place of the written quote, the label and the link stay, and one undo
  brings the text back. If your words differ from the recording, or have a comment, they stay above the clip. The recordings are kept in `data/linked`.
  Without the words, "O-Ton (link)" gets all of the recording, from the time in the link (`t=95`). Trim it, or write the
  words later and their passage takes its place. Links in host lines are left alone. Needs local Whisper, and only use recordings you may use.
- **Quotes from the open folder get their clip by themselves**: open a script and the folder with its recordings. Papercut
  compares every quote with all transcripts, takes the best place and puts the clip below the quote. Nothing asks you
  while you write. Clips to check have a dashed border and a question mark: click it if the clip is right. The speaker
  button lists them together with the quotes that were not found, and offers to transcribe the recordings that have no
  transcript yet. One undo takes back everything that was inserted together. "Look for missing clips again" in the list
  brings deleted clips back.
- Each recording shows an overview waveform, markers (press M) and the transcript
  with the word that is playing highlighted. Click a word to jump, drag on the waveform to scrub.
- Pinch on the waveform to zoom in around the playhead, down to two seconds, and swipe left and right to move.
  While it plays, the waveform runs below the playhead. The keys + and − zoom, 0 shows everything.
- Passages already used in the script are marked in the transcript and on the waveform.
- **Move or rename your folders**: transcripts, markers, corrected names and the clips in your scripts stay with their
  recording. If Papercut does not find it by itself, open the new folder once in the panel. Keep the names of the files.

**Transcription (local)**
- Local Whisper with word timestamps. Nothing is uploaded.
- **Gets the most out of your Mac**: with Apple silicon it runs on the graphics chip, with a model that fits
  the memory. If that fails, the processor takes over. Switch between **Fast** and **Accurate**; the
  tooltip says which model that is on your computer.
- Long pauses are left out, because Whisper makes up text there. The times still match the recording.
- Transcribe a single file or a **whole folder overnight** as a queue (the Mac stays awake while it runs).
- **Speakers are told apart and named** after the transcription, also locally. Names come from the
  conversation ("I'm …", "Thanks, …"), the file's name and tags, and the script's roles (`HOST (MAYA):`,
  `MOD:`). Click a name in the transcript to correct it; clips in your scripts follow.
- **Search what was said** across every transcript in a folder, while you type. Click a hit to jump there.
- **Search by meaning** in the same field, below the exact hits: ask for "the moment he talks about being afraid" and find it, even if those words were
  never said, across languages too. Also local. The closest passages come first; the last
  ones can be far off.

**Audio clips in the script**
- Select words in a transcript and drag them into the script. They become a clip ("pill").
- **Insert whole transcript** takes all of it, with one clip per paragraph. ⌘A in the recordings panel selects the whole transcript.
- Drag a whole audio file (a gong, a music bed) into the script as a clip.
- Write before, between and after clips like around any other word. Typing never overwrites a clip, and
  Backspace selects it before it deletes it.
- Space plays the clip you are on. Select words inside a clip and press Space to hear only them. Backspace cuts them.
- With the cursor in a clip's words and nothing selected, Backspace selects the whole clip. A second press deletes it.
- Open a cut and drag the two handles on the waveform to adjust the removed interval.
  A click anywhere else in the script, also on the words of the clip, closes it again.

## A quick tour

All pictures show the fictional example episode from [`examples/demo`](examples/demo/README.md).
The start screen asks for your script and your recordings. A click on "papercut" at the top leads back to it.
"New script" leads into the app with a blank page: write, drop a file there, or open one of your scripts from the list on the left.
Most of the time you work with both side panels closed: just the page.

| | |
| --- | --- |
| ![Script editor](docs/1-script.png) **Start on a clean page.** Write or import a script; clips sit right between the lines. | ![Recordings](docs/2-recordings.png) **Open the recordings panel** on the right (⌘J). |
| ![Folder](docs/3-folder.png) **Browse a folder** and transcribe it locally, one file or all at once. | ![Transcript](docs/4-transcript.png) **Select words** in a transcript. The waveform shows the selection live. |
| ![Drag into the script](docs/5-drag-into-script.png) **Drag the selection into the script.** It becomes a playable clip. | ![Stretch a clip](docs/6-stretch-clip.png) **Pull a clip's handles** to open it wider or tighter, with the waveform to guide you. |
| ![Search](docs/7-search.png) **Search what was said** across every transcript in a folder: exact hits first, below them what is similar in meaning. | ![Scripts](docs/8-scripts.png) **Your scripts and folders** live in the left panel (⌘\\). |
| ![Light look](docs/9-light.png) **Prefer it light?** The half-filled circle at the top right switches to ink on paper. | |

## A rough cut for the audio editor

The editorial team does the first cut in text. Once the script and its clips are in place,
choose **Export → Rough cut for the audio editor**. Papercut writes a folder with:

- **an AAF** for Pro Tools, Logic, Nuendo, Resolve and others. Every clip is placed and trimmed,
  each recording (and each speaker in it) has its own track, and the recordings are embedded in
  full, so the audio editor can pull both edges of every clip open.
- **one WAV per track**, all starting at 00:00:00 and exactly the same length, for any DAW that
  does not read AAF.
- **a mix WAV** of the whole rough cut to listen through.
- **a cut list** with every clip's source and in/out times, and the checks below.

Script text between clips becomes silence of its reading time (150 words per minute), so the host
lines can be recorded into the gaps. Headings are not counted. Before writing anything, the export
checks for **passages used twice** and **duplicate recordings** (the same audio under two names),
and for **drift**: recordings whose stated length differs from what actually decodes. Everything
is converted to 48 kHz / 24-bit sample-exact, and all positions are whole samples, so tracks
cannot slide against each other. At the end it reads the AAF back and confirms that every track,
the mix and the AAF have the same length.

## What it cannot do yet

Be aware of these gaps before you rely on it:

- **The AAF has only been checked by reading it back,** not yet by opening it in every DAW. Try
  it in yours with a short script first. Recordings recorded on separate devices are not
  aligned against each other.
- **The AI voice speaks German and English.** Common words in a sentence decide which, so an English name inside a German
  sentence is read by the German voice. It is a placeholder for the table read; the rough cut still leaves silence for the host.
- **Who speaks can be wrong,** above all in scripts without any label. Guesses are marked, but look through
  the margin before you rely on it. The style of the words is judged by simple rules for German and English.
- **Search by meaning can miss.** In a small test with 60 English and German questions, the right passage came
  first for 8 out of 10. It has not been tried with hours of real interviews yet.
- **Microphone bleed** is checked automatically for parallel mono PCM WAV files, such as
  `Studio_1#02.wav` and `Studio_2#02.wav`, with matching duration and sample format. Papercut looks for
  recurring, louder copies of quiet phrases on another track. Without enough evidence it keeps the words.
  The original transcript, audio and clips stay intact. Simultaneous voices can still be hard to separate.
- Speaker names can come from introductions, matching lines in a script or two people greeting each other
  by names listed in the script. Manual corrections take priority.
- **Speaker recognition can be wrong.** It has only been tested with the synthetic voices of the example
  episode. Very similar voices, people talking over each other and one-word answers are hard to tell
  apart. Without a clue to the name, a speaker stays "Speaker 1".
- macOS first. The open dialog and "stay awake" use macOS tools. Other systems may work but are untested.
- Scripts are stored in a local `data/` folder of the app, not yet as project folders.

## Getting started

You need macOS, Python 3.10+ and Node.js (only to build the app once).

1. Double-click **`Setup Papercut.command`**. It builds the app, creates `.venv` with
   Whisper, speaker recognition, the search by meaning and the AI voice, and downloads their models into `models/`.
   It also builds **`Papercut.app`**, if Apple's command line tools are installed (`xcode-select --install`).
2. Double-click **`Papercut.app`**, or drag it into the Dock and start it there. The app is only the window: your
   scripts and models stay in this folder. After moving the folder, run `mac/build.sh` again.

Prefer the browser? Double-click **`Start Papercut.command`** and keep the window open.
The app opens at <http://127.0.0.1:8790>.

Already have Whisper installed somewhere else? Create `data/config.json`:

```json
{
  "whisperPython": "~/path/to/venv/bin/python",
  "whisperModels": "~/path/to/whisper-models",
  "roots": ["~/Music/Recordings"]
}
```

Speaker recognition and the search by meaning need a few more packages in that environment, and the search
its language model:

```sh
~/path/to/venv/bin/python -m pip install librosa scipy webrtcvad-wheels
~/path/to/venv/bin/python -m pip install --no-deps resemblyzer
~/path/to/venv/bin/python -m pip install onnxruntime "tokenizers<1"
./server/get_meaning_model.sh
```

The AI voice for the table read needs two packages there and its models, one for German and one for English:

```sh
~/path/to/venv/bin/python -m pip install safetensors ptts==0.10.2
./server/get_voice.sh
./server/get_english_voice.sh
```

Whisper on the graphics chip of Macs with Apple silicon gets its own environment `.venv-gpu`, so yours stays
as it is. This installs it with the models that suit the Mac (up to 2 GB), and the voice detector that finds long pauses:

```sh
PYTHON=python3.12 ./server/get_whisper_extras.sh   # Python 3.11 or newer
```

`"model": "medium"` in `data/config.json` sets one Whisper model by hand. Fast and Accurate then disappear.

`roots` limits which folders the app may browse (default: your home folder). Audio files you open one by one are kept under `recordings`.


## How it works

| Part | What it is |
| --- | --- |
| `src/` | The app: TypeScript, Vite and Tiptap (ProseMirror). Builds to a single file `app/index.html`. |
| `src/script/`, `src/recordings/` | The two halves of the app: the script on the left, the recordings panel on the right. |
| `server/scripttopod.py` | A small local server (Python standard library only) on `127.0.0.1:8790`. `web.py` takes the requests, `routes.py` lists which function in `answers/` handles each, and the work is in one module per job: files, waveforms, transcripts, the transcription queue, the import from links, the rough cut. It only accepts requests from this machine. |
| `mac/` | The Mac app: a window for the page, which starts and ends the server. `build.sh` builds it, the icon comes from `assets/app-icon.svg`. |
| `server/whisper_worker.py` | Runs Whisper for one file and writes the transcript into the app cache. `whisper_speed.py` picks the model and the chip, `speech.py` leaves out long pauses. |
| `server/speakers.py` | Who speaks: starts `speakers_worker.py`, which tells the voices apart, lets `speaker_names.py` guess the names, and keeps your corrections. |
| `server/meaning.py` | Search by meaning: cuts transcripts into passages and keeps their index. `meaning_model.py` runs `meaning_worker.py`, the process with the language model. |
| `server/voice.py` | The AI voice: runs `voice_worker.py` (German) and `voice_english_worker.py`, and keeps every spoken line. |
| `server/export_worker.py` | Builds the rough cut (AAF, track WAVs, mix, cut list) in its own process. The steps are in `server/export/`. |
| `tests/` | Unit tests for the server and the export timeline, and browser tests with the demo episode. |

Transcripts next to a recording (`name.json` in Whisper's JSON format) are picked up automatically.

## Checks and recovery

Run `python3 -B server/doctor.py` from this folder. It checks the build, library format, worker imports, model files and audio tools.
It prints one line per module and exits with code 1 on failure. Run it in a regular Mac terminal for access to Metal.

The service keeps the existing `data/state.json` format. A save checks the version that the window actually opened.
If another window saved first, the app leaves its work in place and keeps your version in `data/backups/conflict-*.json`.
A window with a conflict cannot save over the other window. Export any edits you want to keep, then reload.
On a connection failure, a browser with available storage keeps a draft and offers a JSON download on reopening.

### Restore the whole script library

Close Papercut and its service first. The backup covers scripts and editor settings. Recordings, transcripts and app configuration stay separate.

```sh
python3 -B server/recover.py                                  # list backups and script counts
python3 -B server/recover.py data/backups/previous.json       # check only
python3 -B server/recover.py data/backups/previous.json --apply
```

Choose the wanted JSON path in the last two commands. The tool preserves the replaced file, including damaged bytes, as
`data/backups/before-restore-*.json`. In addition to the previous save, the app keeps 48 hourly snapshots.
Conflict and pre-restore files stay until you remove them. Keep an independent backup of the project and source recordings.

## Development

```sh
npm ci
npm run dev      # app with hot reload (start the server too)
npm run build    # writes app/index.html
python3 server/scripttopod.py
```

Tests (also run on GitHub for every push):

```sh
npm test            # typecheck, build, unit tests, browser tests
npm run test:unit   # server, export timeline and clip times, takes a second
npm run test:e2e    # browser tests against separate services with temporary data
npm run test:e2e pills.cjs   # only one of them
npm run lint        # Biome and ruff (pip install ruff); npm run format fixes what it can
```

The browser tests need ffmpeg, poppler (`pdftotext`) and a Playwright Chromium (`npx playwright install chromium`); the import
checks also need `yt-dlp` and are skipped without it.
They never touch your scripts or exports. A map of the modules and the rules for
new code are in [CLAUDE.md](CLAUDE.md). Without `pyaaf2` the AAF check is skipped.

## Roadmap

See [ROADMAP.md](ROADMAP.md) and what changed in [CHANGELOG.md](CHANGELOG.md). Next up: a field test with a real episode.

## License

No license has been chosen yet. All rights reserved.

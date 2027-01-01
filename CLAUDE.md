# Working on Papercut

A local app for scripts and recordings: TypeScript, Vite and Tiptap in `src/`, a server with only
the Python standard library in `server/`. What comes next is in [ROADMAP.md](ROADMAP.md).

## Where things belong

| Place | Job |
| --- | --- |
| `src/rename.ts` | Plain-text rename for scripts and project display names |
| `src/audio/loudness.ts` | Bounded playback gain for decoded script audio and scrubbing |
| `src/script/pages/cards.ts` | Position comment threads beside their anchors after layout and zoom |
| `src/main.ts` | Starts everything, nothing else |
| `src/shell.ts`, `layout.ts`, `ui.ts` | The page's HTML, panels and their sizes, menus and messages |
| `src/theme.ts` | The dark look (the default) and the light one; their colours are in `src/style/base.css` |
| `src/util.ts`, `icons.ts`, `speakers.ts` | Shared helpers. Look here before writing one |
| `src/api.ts`, `store.ts`, `drafts.ts` | Service requests, serialized saves and per-window browser drafts |
| `server/state_store.py`, `recover.py` | Revision checks, backups and offline recovery |
| `server/doctor.py` | Read-only dependency checks. See [AGENTS.md](AGENTS.md) for handoff |
| `src/macApp.ts` | What the Mac app asks of the page: save before it quits, show a folder |
| `src/audio/*` | Sound for clips. `output.ts` holds the one output: whoever claims it stops the others |
| `src/script/session.ts` | The open script, the editor and the hooks `opened`, `edited`, `selected` |
| `src/script/*` | One file per part of the script side: toolbar, comments, tree, import … |
| `src/script/start.ts` | The start screen, which shows while no script is open; its picture is in `src/pictures/` |
| `src/script/outline.ts` | The contents beside the page, or as short lines where there is no room |
| `src/script/keys.ts` | Tab and other keys as in a word processor |
| `src/script/pages/model.ts` | Every rule for where a page ends, as pure functions |
| `src/script/pages/measure.ts`, `space.ts`, `view.ts` | Reads the heights of the text, pushes lines to the next page, draws the sheets |
| `src/script/pages/scale.ts` | Makes the pages smaller in a narrow column |
| `src/script/pages/break.ts` | Page breaks by hand |
| `src/script/pages/running.ts` | Header and footer on every sheet; `print.css` puts the sheets on paper, too |
| `src/script/clip/model.ts` | Every rule for a clip's times and words, as pure functions |
| `src/script/clip/view.ts` | Puts one clip together from `label`, `words`, `panel`, `waveform` and `drag` |
| `src/script/clip/insert.ts` | Clips from the recordings: one into the line, several as paragraphs of their own |
| `src/script/clip/pages.ts` | A clip longer than a page: the spaces between its lines at every page end |
| `src/script/clip/caret.ts` | The cursor before and behind a clip of several lines |
| `src/script/clip/around.ts`, `inside.ts` | Keys and selection next to clips, and with the cursor in one |
| `src/script/word/import.ts` | Word files: marks what mammoth would lose, converts, puts it back |
| `src/script/word/file.ts` | The XML inside a Word file and its styles |
| `src/script/word/looks.ts`, `fonts.ts`, `tables.ts`, `pictures.ts`, `running.ts` | One file per thing that is marked and put back; `running.ts` reads headers and footers |
| `src/script/toWord/export.ts` | The script as a Word document: puts the parts below together |
| `src/script/toWord/clips.ts` | Every rule for how a clip stands in the document, as pure functions |
| `src/script/toWord/blocks.ts`, `tables.ts`, `inline.ts`, `looks.ts` | Paragraphs and lists; tables; what stands in a line; fonts and colours |
| `src/script/toWord/edges.ts`, `comments.ts`, `styles.ts` | Headers and footers; comments; the styles and numbering of the document |
| `src/script/toWord/xml.ts`, `parts.ts` | Writes elements; the files, links and pictures inside the Word file |
| `src/script/word/origins.ts` | Where every block of the script stood in its Word file |
| `src/script/original.ts` | Keeps the Word file a script was imported from, through the service |
| `src/script/toWord/original/export.ts`, `baseline.ts` | Exports into that file; what it looked like before, read again for every export |
| `src/script/toWord/original/units.ts`, `align.ts` | The script as a row of paragraphs, which of them was which one, and what changed, as pure functions |
| `src/script/toWord/original/merge.ts`, `tables.ts`, `writer.ts` | Goes through text and cells; rows of tables; writes one paragraph |
| `src/script/toWord/original/strand.ts`, `settings.ts`, `package.ts` | The text of a paragraph letter by letter; its settings; styles, lists, comments, links and pictures of the file |
| `src/script/table.ts`, `picture.ts`, `indent.ts` | Tables, pictures and indents in the editor |
| `src/script/roles/recognise.ts` | Who speaks each line: the order of the clues. Every guess carries a `why` that names its rule |
| `src/script/roles/label.ts`, `names.ts`, `looks.ts`, `style.ts` | One file per clue, as pure functions |
| `src/script/roles/lines.ts`, `look.ts`, `found.ts` | Reads the lines of the script; looks for them in the recordings |
| `src/script/roles/margin.ts`, `correct.ts`, `split.ts` | The names in the margin; corrections by hand; labels below each other on import |
| `src/script/roles/guessed.ts`, `spoken.ts` | The recognised lines, once per version of the script; what of a host line is said |
| `src/script/links/model.ts`, `follow.ts` | Which quotes have a link to their recording, as pure functions; gets their clips in the background |
| `src/script/links/replace.ts` | Which words of a line go when their clip comes, as pure functions |
| `src/script/links/lines.ts`, `clip/below.ts` | Reads the lines with their links and clips; puts clips below or in place of their quotes as one undo step |
| `src/script/web/model.ts`, `view.ts` | Which addresses are written out in the text, as pure functions; shows them as links, opens them, makes them hyperlinks for Word |
| `src/script/nearby/model.ts`, `place.ts` | Which quotes are looked for in the open folder, as pure functions; inserts their clips in the background |
| `src/script/read/plan.ts` | Every rule for what the table read plays and leaves out, as pure functions |
| `src/script/read/read.ts`, `place.ts`, `bar.ts` | Plays the plan; marks where it is and where it starts; play, stop and the menu |
| `src/script/roles/review.ts` | Flagged passages, clips to check and missing clips in the speaker menu |
| `src/script/read/start.ts`, `space.ts` | Clicks in the margin and Space: when Space plays the script and when it does not |
| `src/recordings/context.ts` | The open recording, the panel's view, and `go` to move between views |
| `src/recordings/trail.ts` | Every rule for the path at the top of the panel, as pure functions |
| `src/recordings/zoom.ts` | Every rule for zooming and moving the waveform, as pure functions. It behaves like AV Mapper |
| `src/recordings/wave.ts`, `detail.ts`, `overview.ts` | Pinch, swipe and following the playhead; the waveform in detail; draws it |
| `src/recordings/hits.ts` | Every rule for what the search shows of exact and similar hits, as pure functions |
| `src/recordings/*` | One file per part of the recordings panel |
| `src/style/*` | One file per part of the app. `index.css` sets the order: of two equally specific rules, the later one wins |
| `server/scripttopod.py` | Starts the service, nothing else. With `--app` it ends together with the Mac app |
| `server/web.py`, `routes.py` | HTTP; the `ROUTES` table: which address leads to which answer |
| `server/answers/*`, `params.py` | One short function per request, the work is in the other modules; checks of paths in a request |
| `server/files.py` | Paths, allowed folders, reading and writing JSON |
| `server/moved.py` | Finds the cached results of a recording again after its folder was moved |
| `server/places.py`, `src/script/movedClips.ts` | Where recordings were: markers, corrected names and clips follow a moved folder |
| `server/speakers.py`, `speaker_names.py`, `dialogue.py` | Who speaks: voices and corrections; guessing names from text (pure functions) |
| `server/whisper_speed.py` | Fast or accurate: which Whisper model runs where on this computer |
| `server/levels.py`, `tracks.py`, `speech_groups.py` | Compare microphone envelopes and group speech for transcript and speaker analysis |
| `server/speech.py` | Leaves out long pauses before Whisper, and puts the times back (pure functions) |
| `server/quotes.py` | Finds the lines of a script in the transcripts, word by word |
| `server/nearby.py` | Quotes from the open folder: the best place for each, and why it should be checked |
| `server/linked.py` | Quotes with a link: one download per link, its transcript, the quote as a clip |
| `server/originals.py` | The Word files that scripts were imported from |
| `src/script/read/language.ts` | German or English, sentence by sentence, as pure functions |
| `server/voice.py` | The AI voices, German and English: keeps every spoken line. `get_voice.sh` and `get_english_voice.sh` download the models |
| `server/helper.py` | A process with a model that stays for the next request: search by meaning, voice |
| `server/meaning.py`, `meaning_model.py` | Search by meaning: passages, index and search; the language model |
| `server/export_worker.py`, `export/*` | The rough cut in order; one file per step. `timeline.py` places the clips, as pure functions |
| `mac/*` | The Mac app: `Host.swift` the window, `Service.swift` starts the service, `icon.swift` draws the icon from `assets/app-icon.svg`; `build.sh` builds it |
| `server/*_worker.py` | Own processes, because they need packages from the Whisper environment |

## Rules

- The app is called Papercut, before it was ScriptToPod. The old name stays where nobody sees it and changing it
  would lose something: the key of the saved scripts in `src/store.ts`, `server/scripttopod.py`, `SCRIPTTOPOD_*`,
  and `local.scripttopod`, by which macOS knows the window and the folders the app may open.
- One function, one job: at most 60 lines in TypeScript and 50 statements in Python. `npm run lint`
  checks this. Don't add exceptions.
- Modules don't import each other in a circle. Use the hooks in `session.ts` or `go` in `context.ts`.
- The server runs with Python 3.9 (the one macOS ships) and without packages.
- Catch only the errors you expect. Never replace a file you could not read.
- Text from files goes through `esc()` before it becomes HTML.
- Every new behaviour gets a check in `tests/`: pure rules in `tests/unit/`, the rest in the browser. `npm run lint` and `npm test` pass before a pull request.
- Pull requests go against `main`, never onto another open one.
- Examples and screenshots only use the demo episode, never real recordings or names.

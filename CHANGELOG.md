# Changelog

## Unreleased

**Script and recordings**
- Select words inside a clip and press Space: exactly these words play, and the page stays where it is.
- Pinch to zoom. Use Comments to show or hide threads. Enter saves and Shift+Enter adds a line.
- Assign an AI voice to selected paragraphs. Play starts at the cursor and levels clips and voices for listening.
- Open a folder with Papercut from the Finder or another app, and it shows in Recordings.
- Papercut keeps its sound after a long time in the background. Before, it could stay silent until the next start.
- A shortcut (symbolic link) to a deleted recording no longer stops the search, the transcripts and the quotes of its folder.
- Double-click a script or project name to change it. Import scripts via File, ⌘O or drag and drop.
- Search names, words and meaning in one field. Markers appear as dots. Drag either side of the shaded gap to trim a cut.

**Whole transcripts in the script**
- Without a selection, the button below a transcript inserts all of it. Every paragraph becomes a clip of its own, so each one can
  be played, moved, cut or deleted. A selection over several paragraphs does the same, also when you drag it.
- ⌘A in the recordings panel selects the whole transcript, and only that.
- The cursor before and behind a clip of several lines is as high as a line. Before, it was as high as the clip and looked like its border.
- A clip is easier to delete: with the cursor in its words, Backspace or ⌘A selects all of it and Backspace deletes it. So does
  Backspace with all of its words selected.
- A long clip no longer keeps the Mac app busy when it is selected and you press ⌘ or ⇧. Before, macOS converted every word on
  its own, and Papercut could freeze.
- A clip that is longer than a page goes on over several A4 pages, on screen, in print and in the PDF.

**Addresses in the script are links**
- Every address that starts with `https://`, `http://` or `www.`, and every mail address, is a link: typed, pasted, imported or
  in a script you already have. A bracket or full stop behind it is not part of the link.
- A click on a link opens it in the browser. Option (Alt) and a click puts the cursor there, to change it.

**The AI voice speaks English, too**
- English sentences are read by an English voice, German ones by the German voice, also within one paragraph.
- Run `Setup Papercut.command` once more to download the English voices (about 65 MB).

**The contents stand beside the page**
- The headings moved from the list of scripts to the free space left of the page. The chapter in view is bright.
- With little room, for example beside the recordings, they shrink to short lines. Point at them to see the titles.

**Quotes from the open folder get their clip by themselves**
- With a script and a folder open, every quote that was said in a recording gets its clip, without a click or a question.
- If the words differ, or were said more than once, the best place goes in and is marked with a question mark. The speaker
  button lists these clips and the quotes that were not found, for when you have time.
- Clips you delete or undo stay away until you choose "Look for missing clips again" in that list.

**Quotes with a link get their clip by themselves**
- A quote that is written out and has a public link, in its line or right above or below it, gets its clip without a click:
  Papercut downloads the recording in the background, transcribes it and finds the words. The clip takes the place of the words, the label and
  the link stay. Undo brings the words back. If they differ from the recording or have a comment, they stay above the clip.
- "O-Ton (link)" without the words gets all of the recording at once, from the time in the link (`t=95`). When you write the
  words later, their passage takes its place, unless you cut the clip.
- Another clip further down no longer keeps a quote from getting its own, also with recordings from the open folder.
- Parts left out with dots are cut out. If the words are not in the recording, a message says so and nothing is inserted.
- A line you are writing waits until the cursor leaves it or you pause for ten seconds. A clip you delete or undo stays away.
- A quote with its clip in the line below is no longer listed as missing one.
- YouTube works more reliably: the setup script also installs Deno, which `yt-dlp` needs for some videos. Run it once more.

**No grey box while the script plays**
- The line that is playing no longer gets a grey background. In a clip the word that is playing is still highlighted.

**The cut view closes when you click elsewhere**
- A click anywhere in the script closes the waveform under a clip, now also a click on the words of the same clip.
- A click on a word of a selected clip puts the cursor there, and its words can be selected with the mouse.

**A new Word document that looks like the imported one**
- The export of a script from Word is a new document that takes over everything from the imported file, apart from what you
  changed: styles, footnotes, tracked changes, sections, headers and page settings.
- The imported file itself is never touched, and the new one gets another name if both would have the same.
- New paragraphs, list entries and table rows take over the look of the ones around them.
- Without a change the new document is an exact copy.
- This works for files imported from now on, with the Papercut service running. Copies of the files are kept in `data/originals`.
- Text that you change in the list of footnotes at the end is added as a new paragraph, the footnote itself stays.

**Your scripts are safer**
- Two open windows can no longer overwrite each other. If another window saved first, your version is kept in `data/backups`.
- If the service cannot be reached, the browser keeps a draft and offers it as a download the next time.
- `server/recover.py` lists, checks and restores backups. `server/doctor.py` checks that everything the app needs is there.

**Markers, names and clips survive a move, too**
- After the folder of a recording was moved or renamed, its markers and the speaker names you corrected come along, and
  the clips in all your scripts point to the new place.
- Papercut looks near the old place and in your projects when it starts. If the folder went somewhere else, open it once
  in Recordings. A recording only counts as the same if its name, size and time are.

**Less crosstalk in the transcript**
- Matching mono WAV tracks are checked for microphone bleed automatically. The source audio and full transcripts stay intact.
- The waveform no longer shows names and colours of speakers. They are in the transcript.
- Fewer wrong names: German "im" and two capitalised words in a row no longer count as someone's name.

**Play and pause as fast as you like**
- Pausing a recording before its sound has loaded no longer causes an error.

**Page breaks stay still**
- Empty paragraphs and blank lines no longer make the page breaks jump in the Mac app.

**A red app icon**
- The icon that opens the Mac app shows "pc" in white on red, to match the sister app. The logo inside the app stays as it is.

**A look of its own**
- One typeface, Schibsted Grotesk, instead of three. Titles stand out by their weight: no red italics, no typewriter
  capitals on labels, no numbers in front of questions and headings, and lines only where they separate something.
- The layout, the colours and the scissors stay as they were.
- An empty paragraph at the top of a page no longer makes the page break jump.

**A new start screen**
- One question for the script, one for the recordings, and a large pair of scissors on red. It is laid out like the start screen
  of the sister app, so whoever knows one knows the other.
- A click on "papercut" at the top leads back to it. The buttons of the app are away there.
- "New script" leads to a blank page with your scripts in the list beside it: write, drop a file or open one of them.
- The README opens with it, and all its pictures show the app as it is now.

**Transcripts survive a move**
- Moving or renaming the folder of a recording no longer loses its transcript, recognised speakers and search index.
  Transcripts from before a move are found again if the app still remembers the old folder.

**Zoom into the waveform**
- Pinch zooms in around the playhead, down to single words. A swipe left or right moves the waveform and the transcript
  with it, a click jumps to that time. While it plays, the waveform runs below the playhead until you swipe away.
- "Show all" or the key 0 ends the zoom, + and − work, too.
- The waveform uses its full height, so quiet recordings are easier to read.

**A calmer transcript**
- Nothing turns red while it plays: the word, the clip in the script and the line of the table read are marked in
  greys, and so is selected text. Only the playhead on the waveform stays red.
- Length, speakers and search share one row, and everything starts at the same left edge.
- The list of chapters is gone, so the transcript has the whole width. Your markers are in small rows above the text,
  and only when there are any.
- Speakers and their names are recognised as soon as a recording is opened. There is no button for it any more.

**One search for words and meaning**
- The buttons "Exact words" and "Meaning" are gone. Type a word, a sentence or a thought: the hits come while you
  type, first where it was said word for word, below that the passages that are similar in meaning.
- If nobody said it, only the similar passages show. Of many exact hits the first four show, the rest is one click away.

**Play the script with one click or Space**
- A click in the margin beside a line plays the script from there, the next one stops it. Space then goes on and stops,
  too. In the text Space stays a space; close to the text a click still puts the cursor into the line.
- One round button for play and stop sits in the middle below the page, also for a single clip. It replaces the
  button at the right edge. The voice and what is left out are in the "…" menu beside it.

**Used passages are grey**
- What is already in a script is marked in a calm grey in the transcript and the waveform, in both looks. Red stays
  for the playhead, markers and open questions.

**Export as a Word document**
- A real `.docx` with headings, fonts, sizes, colours, lists, tables, pictures, headers and footers, page breaks
  and comments. It replaces the `.html` export.
- Clips are set apart in the document and marked as "O-Ton" (in English scripts "Clip") with the speaker, the words, the
  recording and the times. A short clip in the middle of a sentence stays in its line, with a tint.
- "Page break before" from Word files is kept on import, too.

**Finding your way in the recordings**
- The path at the top stays readable in deep folders: what has no room moves into a "…" menu with the folders above.
- A back button leads one step up, from a recording to its folder and on. The row you came from is marked.
- The list has groups: projects, folders and recordings. The start shows projects first.
- Transcription and import sit in one row, the filter is right above the list, and "Make project" is next to the
  folder's name.

**ScriptToPod is now Papercut**
- New name in the app, the setup and start scripts and the README, and "pc" as the logo.
- Scripts, settings, transcripts and recordings stay where they are. Nothing has to be moved or set up again.
- The scripts to double-click are now `Setup Papercut.command` and `Start Papercut.command`.
- The Mac app is now `Papercut.app`. An older `ScriptToPod.app` can go, and the new one has to be dragged into the Dock.

**More of the layout from Word**
- Fonts and font sizes, tables with column widths, merged cells and cell colours, and pictures with their size
  and crop come along with the import.
- Headers and footers stand on every page, also in prints and PDFs and from the Mac app, with page numbers and a first page of its own.
- Pages end between the rows of a table. Tab goes to the next cell.
- Pictures are saved inside the script, no larger than the page needs. Pictures from the web are never loaded.
- Text after a page break in the middle of a paragraph keeps its look.

**A dark and a light look**
- The colours of avmapper: light ink on black with red is the new default. The half-filled circle at the bottom
  left switches to ink on paper, with a darker red, and back.
- Errors carry an exclamation mark, so they stay apart from the red of the app.
- The dark look lightens dark text colours so they stay readable. The script keeps its colours, and prints
  and PDFs are always on white.

**Table read**
- Hear the whole script before anything is recorded: an AI voice reads the host lines, the clips play in
  between. The bar says "AI voice" whenever it speaks, and the line that plays is marked.
- It starts at the cursor, Space stops it, and it goes on where it stopped.
- Only lines that are certain are read. Guesses and quotes without a clip are left out and counted; a click
  leads to them. Labels, directions in brackets and crossed-out words are not read.
- Two German voices, and a list for how names and foreign words are said.
- Runs on your own machine. Run the setup script once more: it installs one package and downloads the voice (about 60 MB).

**A Mac app**
- Papercut has its own window and its own place in the Dock, no Terminal and no browser needed. It starts the
  service and ends it when you quit. Changes are saved first, and it asks if a transcription is still running.
- Run the setup script once more, or only `mac/build.sh`, then drag `Papercut.app` into the Dock.

**Buttons that stay put**
- The buttons on the left and right keep their place at the edge of the window. The scripts and the
  recordings open beside them.

**Who speaks**
- The margin shows for every line of a script whether the host says it, someone in a recording, or nobody
  (headings, music, directions). Labels, names, colour, bold and side decide, then the style of the words.
- Lines that are said in a recording of the open folder are recognised without any mark.
- Guesses have a question mark, and the button on the left counts them. One click confirms or corrects,
  and lines with the same name or look follow. The tooltip says why.
- Word files keep text colours, highlighting, alignment and indents.
- "MOD:" and "OT:" below each other in one paragraph become paragraphs of their own on import.

**Faster transcription**
- Whisper runs on the graphics chip of Macs with Apple silicon. The app picks the model from the chip and
  the memory; without the chip, or if it fails, the processor does the work as before.
- Fast or Accurate: a switch next to "Transcribe folder" and at every recording without a transcript. It
  counts for the next transcriptions, the one that is running goes on.
- Whisper no longer hears long pauses, where it made up sentences or repeated itself. A quiet start no
  longer makes it guess the wrong language, which also made it slow.
- For a Whisper installed elsewhere, run `server/get_whisper_extras.sh` once, see the README.

**Lighter, calmer look**
- The photos above the folder lists and the search are gone.

**Folder or files**
- The Mac dialog for recordings now takes single audio files as well as folders, also several at
  once. One file opens right away. Picked files stay on the list at the start of Recordings until
  you take them off with ×; the file itself is never touched.

**Writing like in Word**
- The script is shown on A4 pages. Lines and clips are never cut, headings stay with the text below,
  and the first or last line of a paragraph never stands alone. The number of pages is in the bar.
- In a column narrower than a page, for example beside the recordings, the pages get smaller, as if
  zoomed out. The page breaks stay the same.
- Making the window smaller no longer moves the script sideways for a moment.
- ⌘Enter or the new button starts a new page, Backspace at its top takes the break away. Page breaks
  from Word files are kept, and go out again with the export for Word.
- Print or save as PDF (⌘P): the same pages as on screen, without the app around them.
- Tab puts in a tab or moves a list entry one level deeper, ⇧Tab goes back. With several paragraphs
  selected, all of them are indented. Tabs from Word files are kept.
- Spaces at the end of a line no longer move to the next one.
- Arrow up from the first line leads to the title.

**Opening folders**
- A folder no longer stays at "Loading…" after a look into the home folder. Counting the recordings
  there downloaded Keynote and Pages documents from iCloud, and held up everything else.
- Counting, searching and "Transcribe folder" now leave out the Mac's Library folder and folders that
  are only in iCloud, and the counting stops when you go on. Open such a folder to use it.
- Recordings that are only in iCloud are listed without their duration, instead of being downloaded.

**Search by meaning**
- The transcript search has a second mode, Meaning: describe a moment and find it, even if those words were
  never said, also in another language. It shows whole passages, the closest first.
- It runs on your own machine. New transcripts are read for it after the transcription, older ones
  with the first search in their folder.
- Run the setup script once more: it installs two packages and downloads the language model (about 130 MB).

**Import from links**
- Import from link in a folder: paste a public link (a podcast episode or feed, a video page, an
  audio file). The sound is downloaded into the folder, then transcribed. Of a feed or a list
  it takes the newest or first entry.
- Run the setup script once more: it installs `yt-dlp`, which does the download, and updates it.

## 2026-12-24

**Writing around clips**
- Typing, pasting or pressing Enter while a clip is selected goes on after it. Before, the clip was
  overwritten, for example right after dropping it.
- Backspace and Delete next to a clip select it first; pressing again deletes it. Holding the key
  down stops at the clip.
- The arrow keys walk through the words of a clip and out into the script. Typing or Enter inside a
  clip goes on after it.
- The cursor before, after and between clips is no longer hidden behind the handles. A click on the
  page margin puts it before a clip.
- Selecting across clips marks them as a whole, also when the selection starts inside one.
- A click on a clip's border selects it.
- Copied clips keep their inner cuts. Selected words can be dragged out across a cut.
- Scrubbing at an inner cut goes silent when the mouse is released.
- The clip and audio code is rebuilt in small modules, with unit tests for the clip times.

**Speaker names**
- After a transcription, the voices are told apart and named: from the conversation, the file's name
  and tags, and the script's roles. The tooltip of a name says where it comes from.
- Click a name in the transcript to correct it in the whole recording. The same name for two voices
  makes them one speaker, an empty one brings the recognised name back. Clips follow in every script.
- "Recognise speakers" does the same for recordings that already have a transcript.
- The setup installs the packages for it. If they are missing, transcribing still works.

**Code cleaned up, same app**
- The script and the recordings panel are split into small modules, the server into one module per
  job. Unused code and copied helpers are gone.
- A damaged settings or scripts file is now reported. Before, it was treated as empty and could be
  overwritten by the next save.
- Clicking into a comment's text no longer moves the cursor back into the script.
- Switching folders or recordings quickly no longer shows the answer for the previous one.
- Without Whisper, queued files are marked as failed at once.
- Browser tests for writing, folders, recordings, search and markers; the pill checks run with the
  demo episode. Linting and formatting with Biome and ruff, also on GitHub.

## 2026-12-23

**Same design language as avmapper**
- Fonts: Inter, Instrument Serif for the italic accents, IBM Plex Mono for small labels.
- Paper, sand and ink with hairlines, square buttons, one strong colour: blue here, red in avmapper.
- New logo: "sp" on a blue square.
- Start screen with two numbered steps, waveforms as one filled shape, search hits in ochre.

## 2026-12-18

**Rough cut for the audio editor**
- Export → Rough cut writes an AAF (recordings embedded in full, one track per recording and
  speaker), one WAV per track, a mix WAV and a cut list into `exports/`.
- Text between clips becomes a gap of its reading time; inner cuts of a clip follow each other.
- Checks: passages used twice, duplicate recordings, drift between stated and decoded length,
  all tracks the same length to the sample, AAF read back.
- Setup installs `pyaaf2` (MIT). Without it the export still writes the WAVs.

**Tests**
- `npm test` runs typecheck, build, unit tests and the browser tests; GitHub runs it on every push.
- Unit tests for the export timeline (sample positions, reading-time gaps, tracks, passages used twice).
- Browser tests start their own service with temporary data, so real scripts and exports stay untouched.

## 2026-12-12

**New look**
- Calm paper look with hairlines and quiet round buttons.
- Hand-lettered wordmark in the style of old schematic labels; logo of a pencil whose line runs
  into a waveform (favicon and the scripts button).
- Panel headers with black-and-white pictures and flat pink dabs, every second one in ink blue.
  Each folder keeps its own picture. The picture files stay local (see CREDITS.md).
- Speakers get their own muted text colour.

**Recordings panel**
- Opens as an exact split to the top of the window, lines aligned with the editor; the divider
  can be dragged again (double-click resets to half).
- Selected transcript words show live on the overview waveform.
- Breadcrumbs: the folder above a recording or a search is clickable.
- Clicking the empty space behind the page closes the panel.

**Scripts**
- Imported scripts can carry audio marks (`[[audio: file @ start-end]]`) that become clips.
- English example episode "Signal & Noise" with synthetic voices in `examples/demo`.

**Docs**
- README tour with eight screenshots of the example episode, AAF rough-cut plan, semantic search plan.
- Roadmap reordered.

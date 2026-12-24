# Working on ScriptToPod

A local app for scripts and recordings: TypeScript, Vite and Tiptap in `src/`, a server with only
the Python standard library in `server/`. What comes next is in [ROADMAP.md](ROADMAP.md).

## Where things belong

| Place | Job |
| --- | --- |
| `src/main.ts` | Starts everything, nothing else |
| `src/shell.ts`, `layout.ts`, `ui.ts` | The page's HTML, panels and their sizes, menus and messages |
| `src/util.ts`, `icons.ts`, `speakers.ts` | Shared helpers. Look here before writing one |
| `src/api.ts`, `store.ts`, `audio.ts` | Requests to the server, saved state, the one audio player |
| `src/script/session.ts` | The open script, the editor and the hooks `opened`, `edited`, `selected` |
| `src/script/*` | One file per part of the script side: toolbar, comments, tree, import, clips … |
| `src/recordings/context.ts` | The open recording, the panel's view, and `go` to move between views |
| `src/recordings/*` | One file per part of the recordings panel |
| `server/scripttopod.py` | HTTP and the `ROUTES` table only; the work is in the other modules |
| `server/files.py` | Paths, allowed folders, reading and writing JSON |
| `server/speakers.py`, `speaker_names.py` | Who speaks: voices and corrections; guessing names from text (pure functions) |
| `server/*_worker.py` | Own processes, because they need packages from the Whisper environment |

## Rules

- One function, one job: at most 60 lines in TypeScript and 50 statements in Python. `npm run lint`
  checks this. Don't add exceptions; `pill.ts` and `audio.ts` lose theirs
  when they are rebuilt.
- Modules don't import each other in a circle. Use the hooks in `session.ts` or `go` in `context.ts`.
- The server runs with Python 3.9 (the one macOS ships) and without packages.
- Catch only the errors you expect. Never replace a file you could not read.
- Text from files goes through `esc()` before it becomes HTML.
- Every new behaviour gets a check in `tests/`. `npm run lint` and `npm test` pass before a pull request.
- Pull requests go against `main`, never onto another open one.
- Examples and screenshots only use the demo episode, never real recordings or names.

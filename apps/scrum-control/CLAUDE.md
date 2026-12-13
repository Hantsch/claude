# scrum-control — project rules

Desktop app for Windows and macOS (a window in the taskbar, or in the Dock): the control for ai-scrum projects across the
owner's development folders - what runs, what needs the owner, each project's roadmap, stories and
sprints - and the inbox for the cards that wait on the user. A fork of claude-control 1.1.1. The
spec is [docs/CONCEPT.md](docs/CONCEPT.md); setup and contribution flow are in [CONTRIBUTING.md](CONTRIBUTING.md). Run every command from `apps/scrum-control`.

## Test lanes

| Lane | Trigger | Runs | Blocks | Budget |
| --- | --- | --- | --- | --- |
| Story | local, before a story is done | `npm test` (whole suite) | the story | ≤ 30 s |
| PR | `.github/workflows/scrum-control-validate.yml` at the repo root | typecheck, `npm test`, the Windows package; on a macOS runner the three Mac test files and an unpacked, ad-hoc signed package | the merge | `npm test` ≤ 30 s |
| Release | `.github/workflows/scrum-control-release.yml` at the repo root | when a release is due: `npm test`, build the installer, create the release as a draft; then a macOS job builds the dmg and zip files and publishes it | the release | `npm test` ≤ 30 s; 0 s when nothing releases |
| Perf | `npm run test:perf`, local only | N4/N5 strict 2 s budgets, `fileParallelism: false` | nothing; reports | none (non-blocking) |

Budgets are targets from one local measurement; exceeding one opens a story, nothing enforces it.

A test in `npm test` never compares elapsed time against a number; a speed budget goes to
`test/perf/`, cost is proven by counting (bytes, calls).

**Flaky tests.** A test that fails and then passes on a re-run is a defect, not noise: do not
retry it into green and do not skip it silently. Fix it in the same change, or, when that is not
possible, record it as a story or follow-up and name it in the commit message.

## Rules

- **One scrum parser.** The ai-scrum file formats are known by
  `plugins/scrum-cockpit/hooks/scan.ts` in this repository, imported by relative path. There is
  exactly one copy; never fork it into the app, and never teach the app a format a second time.
  What the app needs from a format - to read it, or to write a card's answer - is added there as
  a pure function with a test in the mod's suite, and the mod's own tests
  (`claude plugin test plugins/scrum-cockpit`) must still pass.
- **Three writes, one removal.** The app writes three things into a project. One is the answer of a
  card - `status:` and the lines under `## Answer` of a file in the project's cards folder (CONCEPT
  §11), from the King in the window or from the court (its answer to a plan question, `answerFromCourt`,
  found only by an `A<number>` id in the asks folder, never rewriting an answered, closed or done card). Only
  `src/main/cards.ts` does it, for a card named by project and id, after reading the
  file again. The other is a new intake file for an idea the owner released at the court (CONCEPT
  §15): the file `intakeFile` (the one parser) names, created exclusively in the intake folder
  (the profile's `intake-path`) of a project the owner ticked for the bridge, only where ai-scrum's
  intake README is already there. Only `src/main/intake.ts` does it; it never overwrites or removes an intake file, never makes a folder and never commits. Its one
  change to an existing file is `setIntakeColumn`: the `column:` line and nothing else, only of a file
  the app wrote itself (named by `intakeFile` for the court id, a plain file, frontmatter id matching,
  source starting `Kingdom,`), so a card moved Konzept to Bereit reaches the project. The third is the court's order of the
  project's ideas (CONCEPT §15): the one file `ORDER.md` in the profile's `ideas-path` folder, rewritten whole,
  by `writeOrder` in the same module, in the sections `## Bereit`, `## Konzept`, `## Offen` (numbering runs on; an old court's order stays a plain list; ids the court marks umgesetzt or abgenommen are left out), only where that folder exists and `ORDER.md` is no link. And the app removes one kind of thing, only when the owner asks: history of the ai-scrum
  files, moved to the bin (CONCEPT §14). Only `src/main/cleanup.ts` does it, with
  `shell.trashItem`, for items main selected from a read made for that call - the renderer names
  kinds and an age, never a path. Nothing is unlinked and nothing is cleaned up by itself.
  The app never edits code, stories or any other project file, never runs a workflow step or a
  git command, never types into a session, and never writes into Claude Code's state. The only
  program it starts for the owner is VS Code, on a project folder, from `src/main/vscode.ts`,
  without a shell. `core/` opens no file for writing.
  `test/unit/boundaries.test.ts` pins all of it; a further writer or spawner has to be argued for there.
- **A prototype is a stranger.** A design prototype is a project's code shown inside the window
  (CONCEPT §13). It runs in the renderer's one sandboxed `<iframe>`, under the `scrum-proto`
  scheme that only `src/main/prototypes.ts` registers, without the app's API, offline, and
  confined to its prototypes folder. Never give it a preload, the app's origin or the network.
- **macOS is the same app behind a seam.** What differs lives in one place each: the jump
  (`Focuser`: `main/focus/focuser.ts` on Windows, `main/focus/mac.ts` on a Mac), the update
  backend (`nsisBackend` / `macBackend` in `main/updater.ts`; the Mac install in
  `main/macInstall.ts` and `core/updates/macInstall.ts`, CONCEPT §9), the window
  (`WindowManager`'s `platform`), and `renderer/lib/platform.ts`. No Mac is at hand: Mac-only
  code takes its system calls as injected parts and is tested with fakes on Windows; what only
  a Mac can prove runs in the validate workflow's macOS job. Do not call Mac behaviour verified
  unless it ran there.
- **Identity.** Nothing the app writes may collide with claude-control (data dir, AppUserModelId,
  toast scheme, autostart entry, update stage) — see CONCEPT §1. Fixture paths that merely
  contain `claude-control` as a folder name are test data, not identity.
- **Network.** The self-update check (on by default, can be turned off in Settings), the
  opt-in exact-context-window lookup and the opt-in bridge to the owner's kingdom are the only
  three requests that ever go out (CONCEPT §10, §15). The bridge is off until the owner switches
  it on and ticks a project; it sends only the contract's fields of the ticked projects
  (`core/bridge/report.ts`, a pure function) to the one configured address, and only
  `main/bridge.ts` does it. What it takes back and acts on is the list of ideas the owner released
  (`core/bridge/ideas.ts` checks it): each becomes an intake file by the one writer above. The contract (version 3; the court accepts 1, 2 and 3) exists twice, byte for byte: the Kingdom's
  `packages/shared/src/bridge/bridge.ts` is the source of truth and both tests pin its sha256 (copy it again, do not edit it
  here). The key lives only in the OS's protected storage; certificate checks are never switched off.
- **A project is named by its key.** The renderer never sends a filesystem path to main; main
  resolves a key in its own lists (the active projects, then the repository folders).
- **`core/` never imports Electron.** Electron lives in `src/main/`; the renderer is a pure view.
- **Line endings.** The app is pinned to LF by `.gitattributes`.

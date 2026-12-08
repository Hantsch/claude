# Scrum Control — concept

A Windows tray app that answers one question across every project you have open:
**is a sprint running, where does it stand, and does any project or session need me?** And it is
where you answer what a project asks of you: the inbox for ai-scrum's cards (§11).

It is a fork of [claude-control](https://github.com/Hantsch/claude-control) 1.1.1 (copied
2026-11-17). claude-control stays a standalone, generic session monitor; Scrum Control is the
same session monitor plus the ai-scrum state of each project — the
[scrum-cockpit](../../../plugins/scrum-cockpit/) mod's view, lifted out of the single session
into a cross-project overview. Everything claude-control documents in
[CLAUDE-CONTROL-CONCEPT.md](CLAUDE-CONTROL-CONCEPT.md), [RESEARCH.md](RESEARCH.md) and
[IMPLEMENTATION.md](IMPLEMENTATION.md) still holds for the session part unless this file says
otherwise.

## 1. Identity — both apps must run side by side

| | claude-control | Scrum Control |
| --- | --- | --- |
| package name | `claude-control` | `scrum-control` |
| product name | Claude Control | Scrum Control |
| appId / AppUserModelId | `solutions.aidu.claude-control` | `solutions.aidu.scrum-control` |
| data dir | `%APPDATA%\claude-control` | `%APPDATA%\scrum-control` |
| toast URI scheme | `claude-control` | `scrum-control` |
| download | `ClaudeControl-<v>-portable.exe` | installer `ScrumControl-Setup-<v>.exe` (NSIS, per user) |
| update cache | `%APPDATA%\claude-control\updates` | `%LOCALAPPDATA%\scrum-control-updater` |
| default global hotkey | `Ctrl+Alt+C` | `Ctrl+Alt+S` |
| releases | GitHub `Hantsch/claude-control` | GitHub `Hantsch/claude`, tags `scrum-control-v<semver>` |

Nothing either app writes (settings, caches, protocol registration, autostart entry, update
stage) may collide with the other's.

## 2. Hosts: Windows and WSL

The user runs Claude Code in two ways: the VS Code extension on Windows, and the `claude` CLI
inside a WSL terminal of a Windows VS Code window. Both must be seen.

- **Roots.** The Windows root is `~/.claude` (or `CLAUDE_CONFIG_DIR`, or the setting). WSL roots
  are discovered: `wsl.exe -l --running -q` (UTF‑16LE output) lists the *running* distros —
  never touch a stopped distro, reading `\\wsl.localhost\<distro>` would boot it. Skip
  `docker-desktop*`. For each, every `//wsl.localhost/<distro>/home/*/.claude` (and
  `/root/.claude`) that has a `sessions/` or `projects/` directory is a root. Re-detect every
  60 s. Node reads these UNC paths fine with forward slashes (verified:
  `//wsl.localhost/Ubuntu/home/hantsch/.claude/sessions`).
- **Session origin.** Every live session carries `host: 'windows' | 'wsl:<distro>'`; the UI shows
  a small `WSL` badge.
- **Liveness in WSL.** A WSL registry entry's `pid` is a Linux pid. Alive =
  `//wsl.localhost/<distro>/proc/<pid>/stat` exists, and when `procStart` is present it equals
  field 22 (`starttime`) of that file (verified: `procStart: "631299"` style values). No
  `wsl.exe` process per tick.
- **Paths.** A WSL cwd `/mnt/<drive>/<rest>` maps to `<DRIVE>:\<rest>`; any other Linux path to
  `//wsl.localhost/<distro>/<path>`. Project identity uses the mapped Windows path, so a WSL
  session in `/mnt/c/development/X` and a Windows session in `c:\development\X` are the **same
  project**. Transcripts are read through the UNC path.
- **Watching.** File-system events over the WSL 9P share are unreliable; WSL roots are polled
  on the existing tick (5 s), Windows roots keep chokidar.
- **Jump to session.** A WSL session has no Windows process chain; jumping focuses the VS Code
  window of its project (§3).

## 3. Projects — what the overview shows

**Open VS Code windows define the overview.**

- An *open window* is an IDE lock `<root>/ide/*.lock` (`pid`, `workspaceFolders`, `ideName`;
  never read `authToken`) whose process is alive, cross-checked — where window enumeration is
  available — against a visible top-level window of that process whose title contains the
  workspace folder's name (titles may carry `[WSL: Ubuntu]` or `(Profile)` decorations;
  claude-control's `windowProbe`/`win32` already handle that). One VS Code process owns one
  window per workspace, so the pid alone is not enough.
- Fallback, for a window whose Claude extension did not write a lock: a top-level window of a
  `Code.exe` process whose title contains the folder name of a **known** project path (session
  cwds and project slugs of all roots, and the folders VS Code itself records in its user data:
  `storage.json` → `windowsState`, `workspaceStorage/*/workspace.json`). Known paths only — nothing
  is guessed from a title. A folder name two known paths share counts only when exactly one of them
  is in VS Code's opened-window list.
- A project *has scrum* when scan.ts says so (`hasScrum`: the project has ai-scrum's profile or
  lock).

Sections, in this order:

1. **Scrum projects** — `hasScrum` and (an open window *or* at least one live session). Shown even
   with no session running.
2. **Other** — not `hasScrum`, and an open window or at least one live session. Every open VS Code
   window is listed in one of the two sections.

A session belongs to the project whose folder contains its (mapped) cwd, the longest match
winning; a session in no open folder is its own project keyed by its cwd. Projects cannot be
hidden: the list is what is open.

## 4. Scrum state per project

- **One parser.** The ai-scrum file formats are parsed by
  `plugins/scrum-cockpit/hooks/scan.ts` in this repository, imported by relative path — there is
  exactly one copy of that parser. The app supplies a Node-fs `Reader`; `configDir` is the
  Windows root. What the app needs from a format - to read it, or to write a card's answer
  (§11) - is added to scan.ts as a pure function with a test in the mod's suite, never built a
  second time in the app; the mod's own tests (`claude plugin test plugins/scrum-cockpit`) must
  still pass.
- **Read-only, with one exception.** The scan reads. The one thing the app writes into a project
  is the answer of a card (§11).
- **Refresh.** On start; on a debounced (500 ms) change under the project's `.claude/` profile,
  sprints path or cards folder (Windows-side projects; WSL-only paths are polled); every 15 s while that
  project's sprint, release check or a session in it runs; else every 60 s.
- **Summary** (`ProjectScrumSummary`, the one shape main and renderer share):
  - ai-scrum version in the project, current milestone, phase name and milestones done/total;
  - active sprint: id, title, `SprintPhase`, stories done/total, focus story id + title, its
    `StoryStage` and step, `stepAt`, trail age (`trailAt`), average minutes per story and an
    estimate of time left;
  - `releasing` sprint and release state/verdict (`yes | NO | UNVERIFIED | not tracked`);
  - next planned sprint; tech debt count/limit (`isDebtDue`); architect count/every
    (`isArchitectDue`); backlog open / ready / unplanned; update hints (`updateHints`);
  - the cards outside `done/`, open and answered, and the count of closed ones (§11);
  - **attention** flags: `stalled` (sprint in progress, trail silent ≥ 15 min, no session of
    the project `working`), `blocked` (focus story stage `blocked`), `releaseNo` (verdict NO),
    `releaseMissed` (record has a missed verdict).

## 5. Tray

The tray shows **sprints, not sessions**.

| Tile | When |
| --- | --- |
| `idle` — thin hollow ring | no sprint running in any shown project |
| `sprint` — disc with a white core (claude-control's `working` shape, sprint colour) | ≥ 1 sprint in progress, nothing needs you |
| `attention` — notched amber disc (claude-control's `waiting` shape) | a stalled sprint, or any session `waiting` (needs you). A blocked story and the release verdict do not raise it: a blocked sprint stalls anyway, and the verdict is shown in the Projects tab, not raised |

The overlay badge counts projects needing attention (a project with a waiting session counts
once). Tooltip: one line per running sprint, `S14 Build 4/12 · claude`, else `No sprint running`.
Shapes, the light/dark palette and the exact-pixel rendering are claude-control's; only the
mapping changes.

## 6. Popover (left click)

```
┌ Scrum Control ───────────────────────────────────┐
│ SCRUM PROJECTS                                    │
│ ● claude        S14 Build 4/12 · 026 D4/5 · 12m   │
│   ▓▓▓▓▓░░░░░░░  M3 Login     ●2 working  WSL      │
│ ◐ Hantsch-MMO   S03 Refine 2/6 · ⚠ stalled 18m    │
│ ○ wow-market    no sprint · next S10 planned      │
│ OTHER                                             │
│ ● Frontend-Scotty            ●1 done              │
└───────────────────────────────────────────────────┘
```

- A scrum row is one line: status dot (project's worst state), name, `WSL` badge when a session
  runs there, the phase strip — sprint id, the six phases by short name (done ones ticked), the
  current one in full and highlighted with, in Build only, stories done
  (`S23 ✓Cla ✓Ref [Build 4/6] Gate Rev Rel`); without a sprint the band line
  (`no sprint · next SNN planned` / `no sprint`) — session counts by status, **Open window**.
  Attention in amber text on a second line only when there is any (`⚠ stalled 18m`,
  `⚠ 1 session needs you`).
- Expanding a row shows the story in focus (id, title, stage and step, deliverables done as a
  small bar), the project's sessions with claude-control's existing session rows and drill-down,
  and a compact scrum block (milestone, time left, tech debt, architect, next sprint).
- *Other* rows behave like claude-control's project groups; every non-scrum open window is
  listed, with or without a session.
- Each project row has **Open window** (focuses its VS Code window); session rows keep **Jump**.
- Keyboard navigation and hidden-session handling stay as they are.

## 7. Main window

Tabs: **Inbox** (first), **Projects** (the one the window opens on), Sessions, History, Settings.

- **Inbox:** the cards that wait on you, across the shown projects (§11). Its count stands on
  the tab, and the cards that hold work next to it in amber, from every tab.
- **Projects:** one card per scrum project — the cockpit's idle rows (Stage, Phase, Release,
  Tech debt with bar, Architect with bar, Backlog, Next) and, while a sprint runs, the phase
  stepper (Clarify → Refine → Build → Gate → Review → Release), the stories as chips (✓ done,
  ● focus), the focus story with its stage and step and start time, time left at the average,
  and the last trail line with its age. No buttons that run commands — the app cannot type into
  a session. **Open window** and **Open folder** (Explorer) only.
- **Projects, collapsed:** one line per project, and under it, while a sprint runs, the phase
  stepper and — in Build — the stories as chips.
- **Settings:** additions — WSL on/off with the detected roots listed (Diagnostics), scrum
  notification toggles.

## 8. Notifications

claude-control's session toasts stay. Added, each with its own toggle, deduplicated per
(project, event, sprint, story), clicking focuses the project's window:

| Event | Default |
| --- | --- |
| sprint started (phase leaves `planned`) | on |
| story done | off |
| sprint reached review / done | on |
| sprint stalled (§4) | on |
| story blocked | on |
| release verdict written (`yes` / `NO` / `UNVERIFIED`) | on |

The first scan after app start establishes the baseline and announces nothing.

## 9. Updates and releases

- **Distribution:** an assisted NSIS installer (`ScrumControl-Setup-<v>.exe`), per user, no admin
  rights, default `%LOCALAPPDATA%\Programs`, Start menu and desktop shortcuts. Its uninstaller
  also removes the autostart Run value and the `scrum-control://` protocol key, but not on an
  update (the old uninstaller runs then too). No portable build.
- **Self-update** (opt-in, off by default) is `electron-updater`'s NSIS updater, behind a policy of
  its own (`core/updates/updateService.ts`): one check a day, a 30-minute backoff after a failure,
  a forced check from Settings. The GitHub provider reads `latest.yml` from the repository's
  *latest* release — plugin releases create no GitHub release, and every `scrum-control-v*` release
  is created with `--latest` — downloads the installer differentially via its `.blockmap` and
  verifies the SHA-512 from `latest.yml`. A finished download is offered once ("Install and
  restart" → `quitAndInstall(silent, run after)`); otherwise it installs silently on the next quit.
  Turning the setting off also stops a downloaded update from installing on quit.
- **Release lane** (in this repository's `.github/workflows/`): on push to `main` touching
  `apps/scrum-control/**`, `plugins/scrum-cockpit/hooks/scan.ts` or
  `plugins/scrum-cockpit/types/index.d.ts`; Windows runner; bump from the Conventional-Commit
  subjects of commits touching those paths since the last `scrum-control-v*` tag; notes from
  `apps/scrum-control/CHANGELOG.md` `## Unreleased`; commits `chore(release): scrum-control
  <v> [skip ci]`, tags `scrum-control-v<v>`, checks `latest.yml` against the installer it built,
  and creates the GitHub release, marked latest, with the installer, its `.blockmap`, `latest.yml`
  and `SHA256SUMS.txt`. Shares the concurrency group of the plugin release so the two never push at
  once. With no tag yet, the first releasable push ships `package.json`'s version (`0.1.0`); a
  `workflow_dispatch` input `version` does the same by hand.
- **PR lane:** on PRs and pushes touching the same paths: `npm ci`, typecheck, `npm test`.

## 10. Not in scope

- Running commands, approving permissions, starting or stopping sessions or sprints.
- Writing into a project beyond a card's answer (§11), or into Claude Code's state.
- Network beyond the two opt-in features (self-update, exact context windows).
- Stopped WSL distros, remote (SSH/container) roots.

## 11. Inbox — the cards that wait on you

ai-scrum writes everything that waits on the user as a **card**: one small file in the project's
cards folder (the profile's `asks-path`, `docs/asks` without the key), of kind `decide`, `do` or
`look`, with the fixed sections Context, Task, Evidence and Answer. The format is ai-scrum's
(`asks/README.md` in the project). The inbox shows the cards of every shown project (§3) in one
list and lets you answer them; this is where the app is more than an overview.

```
┌ Inbox 4  ⚠ 1 holds work   Projects  Sessions  History  Settings ────────────────┐
│ Open 4  Later 0  Answered 1     │ DECIDE  Hantsch-MMO · story 118 · S03 · 2d  A031 │
│ All Decide Do Look  ⚠ Holds only│ ⚠ HOLDS WORK  story 118 stays blocked            │
│ ⚠ HOLDS WORK · 1                │ Who owns the inventory: the server or the client?│
│ ▌DECIDE Who owns the inventory… │ Context  Story 118 adds trading between players… │
│ WORK GOES ON · 3                │ Task     1 The server owns it      RECOMMENDED ⏎ │
│  DO     Add the staging databa… │          2 The client owns it, the server checks │
│  DECIDE How long are price sna… │ Evidence none                                    │
│  LOOK   Does the new minimap r… │ Answer   [Later] [Discuss] [note…        ] [Send]│
│ An answer is written into the…  │ ↑↓ card  1–9 pick  ⏎ recommendation  N note      │
└─────────────────────────────────┴──────────────────────────────────────────────────┘
```

- **Reading.** scan.ts reads the cards outside `done/` into the snapshot, and the summary
  carries them (`cards`, `closedCards`). The cards folder is watched like the sprints path.
- **Lists.** *Open*: the cards that hold work first (`holds:` is not `nothing`), then the
  longest waiting. *Later*: the snoozed ones. *Answered*: until the next workflow command closes
  the card and moves it to `done/`. Filters: project, kind, "holds work only".
- **The card.** Kind, project, story with its title, sprint, age, id; what it holds; the title;
  Context; Task - the options of a `decide` card, option 1 marked as the recommendation and the
  option the work went on with (`assumed`) marked as such, or the numbered steps of a `do` or
  `look` card as a checklist with the `Expect:` line under them; Evidence; Answer.
- **Answering.** An option (a click, or its number; Enter takes the recommendation), `Done` for a
  `do` or `look` card, each with an optional note, or free text. The app writes `status: answered`
  and, under `## Answer`, `<n>. <label>` or `Done` in the first line and the note below it. Undo
  sets `status: open` and empties `## Answer`. An open card whose file already has text under
  Answer shows it, with "Mark as answered".
- **The one write.** `src/main/cards.ts`, and nothing else, writes into a project. The window
  names a card by project and id, never by a path. The file is read again right before the write:
  a card that was answered, closed or moved in the meantime is refused, not overwritten. The path
  must stay inside the project root and be named `A<NNN>….md`. The text transform is scan.ts's
  (`withCardAnswer`, `withoutCardAnswer`), which keeps every other byte of the file. Nothing else
  is written: no story, no other file, no commit, no git command. The next workflow command reads
  the answer, acts on it and closes the card.
- **Later** hides a card until the next local midnight. It is the app's own state
  (`inbox.json` in its data dir) and never reaches the project.
- **Discuss** brings the project's VS Code window forward (§3) and leaves one line that names
  the card in the clipboard, to paste into its session. The app cannot type into a session.
- **Evidence.** A screenshot inside the project (png, jpg, gif, webp, up to 8 MB) is shown as a
  thumbnail and opens larger inside the window; any other file the card names opens with its
  default app. A path that leaves the project root is not read.
- **Keys.** ↑ ↓ (or J K) move between cards, 1–9 pick an option or tick a step, Enter takes the
  recommendation or says Done, N focuses the note, L is Later, D is Discuss, E opens the
  evidence, Z takes the last answer or snooze back.
- **Not in this cut.** Cards of projects that are not shown (no open window and no live
  session); whether a card is committed; a toast for a new card; the tray and its popover, which
  show sprints and sessions as before.

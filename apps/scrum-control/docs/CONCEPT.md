# Scrum Control — concept

A Windows desktop app - a window in the taskbar - that is the control for your projects: **what
runs right now, what needs me, and where does every project of my development folders stand** -
its roadmap, its stories and the sprint each one is in. And it is where you answer what a project
asks of you: the inbox for ai-scrum's cards (§11).

It is a fork of [claude-control](https://github.com/Hantsch/claude-control) 1.1.1 (copied
2026-11-17). claude-control stays a standalone, generic session monitor; Scrum Control is the
same session monitor plus the ai-scrum state of each project — the
[scrum-cockpit](../../../plugins/scrum-cockpit/) mod's view, lifted out of the single session
into a cross-project control window. The session engine is still claude-control's; its session
list, its history view and its tray are not part of Scrum Control's surface. Everything claude-control documents in
[CLAUDE-CONTROL-CONCEPT.md](CLAUDE-CONTROL-CONCEPT.md), [RESEARCH.md](RESEARCH.md) and
[IMPLEMENTATION.md](IMPLEMENTATION.md) still holds for the session part unless this file says
otherwise.

## 1. Identity — both apps must run side by side

| | claude-control | Scrum Control |
| --- | --- | --- |
| package name | `claude-control` | `scrum-control` |
| product name | Claude Control | Scrum Control |
| appId / AppUserModelId | `solutions.aidu.claude-control` | `solutions.aidu.scrum-control` (a dev run: `solutions.aidu.scrum-control.dev`) |
| data dir | `%APPDATA%\claude-control` | `%APPDATA%\scrum-control` |
| toast URI scheme | `claude-control` | `scrum-control` |
| download | `ClaudeControl-<v>-portable.exe` | installer `ScrumControl-Setup-<v>.exe` (NSIS, per user) |
| update cache | `%APPDATA%\claude-control\updates` | `%LOCALAPPDATA%\scrum-control-updater` |
| default global hotkey (brings the window forward) | `Ctrl+Alt+C` | `Ctrl+Alt+S` |
| releases | GitHub `Hantsch/claude-control` | GitHub `Hantsch/claude`, tags `scrum-control-v<semver>` |

Nothing either app writes (settings, caches, protocol registration, autostart entry, update
stage) may collide with the other's.

For checks, `SCRUM_CONTROL_DATA_DIR=<dir>` runs an isolated profile: `<dir>` is the data dir (own
settings), the `scrum-control://` protocol is not registered and the login item is not touched.
Nothing else changes.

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

## 3. Projects

Two lists of projects feed the app. They overlap, and a project in both counts once.

**Active projects** - what is open right now - are the **Active** view's content.

- An *open window* is an IDE lock `<root>/ide/*.lock` (`pid`, `workspaceFolders`, `ideName`;
  never read `authToken`) whose process is alive, cross-checked - where window enumeration is
  available - against a visible top-level window of that process whose title contains the
  workspace folder's name (titles may carry `[WSL: Ubuntu]` or `(Profile)` decorations;
  claude-control's `windowProbe`/`win32` already handle that). One VS Code process owns one
  window per workspace, so the pid alone is not enough.
- Fallback, for a window whose Claude extension did not write a lock: a top-level window of a
  `Code.exe` process whose title contains the folder name of a **known** project path (session
  cwds and project slugs of all roots, the folders VS Code itself records in its user data:
  `storage.json` -> `windowsState`, `workspaceStorage/*/workspace.json`, and the folders of the
  repository projects below). Known paths only - nothing is guessed from a title. A folder name
  two known paths share counts only when exactly one of them is in VS Code's opened-window list.
- A project *has scrum* when scan.ts says so (`hasScrum`: the project has ai-scrum's profile or
  lock).
- A project is active when it has an open window *or* at least one live session. A session
  belongs to the project whose folder contains its (mapped) cwd, the longest match winning; a
  session in no open folder is its own project keyed by its cwd.

**Repository folders** - the owner's development folders - are the **Projects** view's content.
The setting `repositories.roots` (Settings -> Project folders) lists them; default none.

- For each root that is a directory: its child directories, except names that start with `.` and
  `node_modules`, `$RECYCLE.BIN`, `System Volume Information`.
- A directory is a **project** when it contains `.git` (directory or file), `.claude/ai-scrum.md`
  or `.claude/ai-scrum.lock`.
- A child of the root that is not a project is a **group**: its own child directories that are
  projects are listed under its name. Nothing deeper is looked at. A root that is itself a
  project is listed alone and its children are not scanned.
- A project's key is its normalized path (the id space of the active projects), duplicates
  collapse, the list is sorted by group and name, case-insensitively, and holds at most 300
  projects.
- The branch comes from `<project>/.git/HEAD` (a file read, no git command); null when detached.
- A project with ai-scrum state (profile, lock, `docs/ROADMAP.md` or `docs/sprints`) is scanned by
  the one parser (§4), at most four at a time; a scan that fails leaves the project without
  state and records the message.
- Refresh: at start, every 5 minutes, on demand (Rescan, the title bar's refresh button), and for
  one project after the app wrote a card answer into it.
- While no folder is configured, the parent folders of the active projects are offered as
  suggestions, the one with most projects first.
- A repository project's folder also counts as a **known path** for finding a VS Code window
  without a Claude lock (see the fallback above), so its window is recognized as open even when
  no session ever ran there.
- Active projects that are in no repository folder are listed in the Projects view too, in a
  group "Open elsewhere".

Projects cannot be hidden: the Active view is what is open, the Projects view is what is in your
folders.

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
- **Project detail** (`ProjectScrumDetail`), a second shape derived from the same snapshot by a
  pure function, for the project page (§6): the stage and phase; the milestones in roadmap order,
  each `done`, `current` or `planned`; the sprints outside `done/` with their state (`planned`,
  `running`, `done`), their stories and counts, and the number of done sprints; the open stories
  with the sprint that lists them (a not-done sprint first; none means unassigned) and that
  sprint's state, and the number of done stories; the open topics. It is read fresh (a new scan
  of that one project) when a project page opens and every 15 s while it is shown.



## 5. Taskbar

The app is one window in the taskbar. There is no tray icon.

- **Window.** Created at start and shown; closing it quits the app. A second start focuses the
  running window. Started by the login item (`--autostart`), it starts minimized in the taskbar.
- **Icon.** The window carries the app icon: the sprint cycle around three board columns, the
  last one green.
- **Overlay count.** A badge on the taskbar button shows how many things need you: the open cards
  that hold work (§11) plus the active projects that need attention (§4). None when the number
  is 0.
- **Flash.** When that number rises while the window is not focused, the taskbar button flashes
  until the window gets focus.
- **Global shortcut** (default `Ctrl+Alt+S`, changeable in Settings): brings the window forward
  from anywhere; pressed while the window is focused, it minimizes it.
- **Autostart** (Settings -> General): starts with Windows, minimized.

## 6. Projects view and project page

**Projects view.** Every project of the repository folders (§3) as a tile, grouped by folder
(the root's folder name for projects directly under it; "Open elsewhere" last), with a search
box and the filters All, ai-scrum, Needs me, Running and Open, and Rescan. Inside a group: needs
me first, then active ones, then by name. A tile shows the name with a live dot when the project
is active, chips (ai-scrum version or "no ai-scrum", WSL), group and branch, the band line, a
progress bar (the running sprint, else milestones done/total) with the current milestone, and
counts (cards, open stories, unassigned ones). On hover: **Open in VS Code**, **Open folder**.
*Needs me* is an open card that holds work, an active project that needs attention, or a scrum
attention flag; *Running* is a sprint or release check in progress; *Open* is active. With no
folder configured the view says so and offers the suggestions and "Choose folder...".

**Project page.** A click on a tile opens the page inside the window, with a back button. It
reads the project's detail (§4) when it opens and every 15 s while shown.

```
+-----------------------------------------------------------------------------+
| < Projects                                                                  |
| claude   C:\development\Hantsch\claude          [main] [Stage: default] [4.15]|
| window open  - 2 sessions working     [Open in VS Code] [Open folder] [Copy] |
+-----------------------------------------------------------------------------+
| Milestones 3/5 | Sprints done 13 | Open stories 9 | Unassigned 2 | Cards 3 |  |
+-----------------------------------------------------------------------------+
| NOW             S14 Build 4/12 - 026 D4/5 - 12m left        release: not yet |
| WAITING ON YOU  DECIDE  Who owns the inventory?          holds work     2d   |
| ROADMAP         v M1 Foundation   v M2 Board   (o) M3 Login [S14]   o M4 ... |
| STORIES         id   title             status       kind     deliv   sprint  |
|                 026  Login form        in-progress  feature  4/5    S14 run  |
|                 031  Rate limit        ready        debt     0/3    unassigned|
|                 All | Unassigned | In a sprint                  + 41 done     |
| SPRINTS         S14 running M3 [026][027]     S15 planned M3 [031]  + 13 done|
| SESSIONS        ● Fix login  working  2m  [Jump]                             |
+-----------------------------------------------------------------------------+
```

- **Now:** the running sprint (phase strip, story in focus, time left), or the releasing sprint,
  or "No sprint running - next S10 planned"; the release verdict; attention reasons.
- **Waiting on you:** the project's open cards (kind, title, what it holds, age); a click goes to
  the Inbox with this project filtered and the card selected. None: "Nothing waits on you here."
- **Roadmap:** the phase, the milestones as a vertical timeline (done, current, planned), open
  topics under it.
- **Stories:** the open stories with status, kind, deliverables done/total and **the sprint each
  one is in** - or "unassigned", in amber. Filter: All, Unassigned, In a sprint.
- **Sprints:** the sprints outside `done/` with state, milestone and story chips.
- **Sessions:** an active project's live sessions, each with **Jump**.
- Without ai-scrum: the header, the sessions, and a note that ai-scrum is not set up here.
- No button runs a command: the app cannot type into a session. **Open in VS Code** brings the
  project's window forward or starts VS Code on the folder (§10).

## 7. Main window

A frameless window with its own title bar (drag region, refresh, minimize, maximize, close),
default 1280 x 800, at least 980 x 620; its bounds and maximized state are remembered.

```
+----------------+------------------------------------------------------+
| [mark] Scrum   |  (drag region)                      [refresh] _ [] X |
|        Control +------------------------------------------------------+
|                |  View header: title, subtitle, toolbar               |
|  Inbox      4  |                                                      |
|  Active     3  |  View content                                        |
|  Projects  42  |                                                      |
|                |                                                      |
|  [update pill] |                                                      |
|  Settings      |                                                      |
|  v0.4.0        |                                                      |
+----------------+------------------------------------------------------+
```

The rail on the left has four views; the window opens on the one used last (**Active** the first
time), or on the one `--show <view>` / `CC_SHOW_WINDOW=<view>` names (`inbox`, `active`,
`projects`, `settings`).

- **Inbox:** the cards that wait on you across every known project (§11). The count of open cards
  stands on the rail, in amber while any of them holds work; a click opens the Inbox with those
  cards first.
- **Active:** one card per active project (§3) - the cockpit's idle rows (Stage, Phase, Release,
  Tech debt with bar, Architect with bar, Backlog, Next) and, while a sprint runs, the phase
  stepper (Clarify -> Refine -> Build -> Gate -> Review -> Release), the stories as chips (done,
  focus), the focus story with its stage and step and start time, time left at the average, and
  the last trail line with its age. Expanded, it lists the project's live sessions (status,
  title, age, `WSL` badge, context gauge, **Jump**). Actions on every row: **Open in VS Code**
  (labelled **Bring forward** while the project has a window open), **Open folder**, **Details**
  (the project page). A WSL session has no Windows process chain; Jump
  focuses the VS Code window of its project.
- **Projects:** §6.
- **Settings:** sections in this order. *Updates* (status, the switch, Check now, Install and
  restart); *General* (start with Windows, global shortcut); *Project folders* (the roots, Add
  folder, suggestions); *Notifications* (master switch, session toasts, the sprint events, §8);
  *Sessions* (what the Active view hides); *Advanced* (Claude data directory, WSL on/off, work
  threshold, event debounce, liveness tick, exact context windows online); *About and
  diagnostics* (detected roots, registered protocol, the privacy note, reset to defaults).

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

The first scan after app start establishes the baseline and announces nothing. The master switch
(Settings -> Notifications) turns every toast off, the session toasts and these alike; the
toggles above only matter while it is on.

## 9. Updates and releases

- **Distribution:** an assisted NSIS installer (`ScrumControl-Setup-<v>.exe`), per user, no admin
  rights, default `%LOCALAPPDATA%\Programs`, Start menu and desktop shortcuts. Its uninstaller
  also removes the autostart Run value and the `scrum-control://` protocol key, but not on an
  update (the old uninstaller runs then too). No portable build.
- **Self-update** (on by default, can be turned off in Settings -> Updates) is `electron-updater`'s NSIS updater, behind a policy of
  its own (`core/updates/updateService.ts`): one check a day, a 30-minute backoff after a failure,
  a forced check from Settings. The GitHub provider reads `latest.yml` from the repository's
  *latest* release — plugin releases create no GitHub release, and every `scrum-control-v*` release
  is created with `--latest` — downloads the installer differentially via its `.blockmap` and
  verifies the SHA-512 from `latest.yml`. A finished download is offered once ("Install and
  restart" → `quitAndInstall(silent, run after)`); otherwise it installs silently on the next quit.
  Turning the setting off also stops a downloaded update from installing on quit. The default
  changed from off to on with settings schema version 3; a settings file older than that with the
  switch off is switched on once, because that value was the old default and cannot be told apart
  from a choice.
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

- Typing into a session, running a workflow step or a git command, approving permissions,
  starting or stopping sessions or sprints.
- Writing into a project beyond a card's answer (§11), or into Claude Code's state.
- Starting a program other than VS Code: **Open in VS Code** starts VS Code on a project folder
  (`Code.exe`, else Insiders, else the `vscode://` link) and nothing else; it is in scope.
- Network beyond the update check (on by default, can be turned off) and the opt-in exact-context-window lookup.
- Stopped WSL distros, remote (SSH/container) roots.

## 11. Inbox — the cards that wait on you

ai-scrum writes everything that waits on the user as a **card**: one small file in the project's
cards folder (the profile's `asks-path`, `docs/asks` without the key), of kind `decide`, `do` or
`look`, with the fixed sections Context, Task, Evidence and Answer. The format is ai-scrum's
(`asks/README.md` in the project). The inbox shows the cards of every known project in one
list: the active ones and every project of the repository folders (§3), a project in both counting once with the active one's state and lets you answer them; this is where the app is more than an overview.

```
┌ Scrum Control ─ Inbox 4 ──── Active 3 ─ Projects 42 ─ Settings ─ (rail) ────────┐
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
  names a card by project key and id, never by a path. The file is read again right before the write:
  a card that was answered, closed or moved in the meantime is refused, not overwritten. The path
  must stay inside the project root and be named `A<NNN>….md`. The text transform is scan.ts's
  (`withCardAnswer`, `withoutCardAnswer`), which keeps every other byte of the file. Nothing else
  is written: no story, no other file, no commit, no git command. The next workflow command reads
  the answer, acts on it and closes the card.
- **Later** hides a card until the next local midnight. It is the app's own state
  (`inbox.json` in its data dir) and never reaches the project.
- **Discuss** brings the project's VS Code window forward - or starts VS Code on the project when
  it has no open window (§10) - and leaves one line that names the card in the clipboard, to paste
  into its session. The app cannot type into a session.
- **Evidence.** A screenshot inside the project (png, jpg, gif, webp, up to 8 MB) is shown as a
  thumbnail and opens larger inside the window; any other file the card names opens with its
  default app. A path that leaves the project root is not read.
- **Keys.** ↑ ↓ (or J K) move between cards, 1–9 pick an option or tick a step, Enter takes the
  recommendation or says Done, N focuses the note, L is Later, D is Discuss, E opens the
  evidence, Z takes the last answer or snooze back.
- **Not in this cut.** Cards of projects that are in no repository folder and are not open;
  whether a card is committed; a toast for a new card.

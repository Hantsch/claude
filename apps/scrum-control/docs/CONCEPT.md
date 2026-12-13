# Scrum Control — concept

A desktop app for Windows and macOS - a window in the taskbar, or in the Dock - that is the
control for your projects: **what runs right now, what needs me, and where does every project of
my development folders stand** - its roadmap, its stories and the sprint each one is in. And it
is where you answer what a project asks of you: the inbox for ai-scrum's cards (§11).

Windows is where the app is developed and tried. macOS is supported from the same code; what
differs there is named where it differs (§1, §2, §5, §9), and what has not been tried on a Mac
is listed in the README's known limits.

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

**On macOS** the identity is the same in the system's own places: the bundle identifier is the
appId, the data dir `~/Library/Application Support/scrum-control`, the update cache
`~/Library/Caches/scrum-control-updater`, the download a disk image
`ScrumControl-<v>-<arch>-mac.dmg` (`arm64` for Apple silicon, `x64` for Intel). The toast URI
scheme is Windows only (§8).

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

**macOS** has one root, `~/.claude` (or `CLAUDE_CONFIG_DIR`, or the setting), read and watched
like the Windows root; there is no WSL. What differs is the jump (`main/focus/mac.ts`):

- macOS lets an app list or raise another app's windows only with the Accessibility or the
  Screen Recording permission. The app asks for neither, so no window is enumerated.
- **The app that hosts a session** is found in the process table (`/bin/ps`, one call): the
  session's parent chain is walked to the first process whose executable lies inside an
  application bundle - VS Code, a terminal, or the Claude desktop app.
- **That app is brought forward** with `/usr/bin/open -a <bundle>`, which needs no permission.
  VS Code and the editors built on it also get the folder, which makes them raise the window
  that has it open - but only a folder the editor is known to have open (the session's IDE
  lock, else its own window list): any other folder would start a new window.
- **What it cannot do, and says so:** pick one tab of a terminal, or one session inside the
  **Claude desktop app**. The app comes forward; the session is chosen there.
- A session of the Claude desktop app is seen like any other: through Claude Code's registry and
  transcripts under the root. The app reads nothing of the Claude app's own state.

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
  exactly one copy of that parser. It also reads the court's `ORDER.md` of the ideas folder and returns each idea's `column` (`Idea.column`). The app supplies a Node-fs `Reader`; `configDir` is the
  Windows root. What the app needs from a format - to read it, or to write a card's answer
  (§11) - is added to scan.ts as a pure function with a test in the mod's suite, never built a
  second time in the app; the mod's own tests (`claude plugin test plugins/scrum-cockpit`) must
  still pass.
- **Read-only, but for three writes.** The scan reads. The app writes three things into a project: the
  answer of a card (§11), a new intake file for an idea the owner released at the court (§15), and the
  court's order of the project's ideas into the one file `ORDER.md` of its `ideas-path` folder (§15).
  The scan also reads the intake folder (`Snapshot.intake`, `intakeFolder`, `intakeKnown`).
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
- **macOS.** The window sits in the Dock. The count is the Dock icon's badge, and a rise while
  the window is in the background makes the icon bounce once. The window buttons are the
  system's (top left, above the rail); the app draws none of its own there. The window's own
  shortcuts take the command key instead of Ctrl (`Cmd+1` to `Cmd+5`, `Cmd+F`). Autostart is a
  login item ("Start at login").

## 6. Projects view and project page

**Projects view.** Every project of the repository folders (§3) as a tile, grouped by folder
(the root's folder name for projects directly under it; "Open elsewhere" last). The head - title,
Rescan, and a toolbar with the search box, the filters and the order - stays in place while the
tiles scroll. The search box takes the room the window leaves (up to 560px). The filters are All,
Favourites, ai-scrum, Needs me, Running and Open. The order is one of:

| Order | What it does |
| --- | --- |
| Needs me first (default) | inside each folder: needs me, then starred, then active, then by name |
| Last worked on | the folders give way to *Today*, *Last 7 days*, *Last 30 days*, *Longer ago*, *No sessions yet*; the most recent first |
| Name | inside each folder, by name |

The order is remembered across restarts. A tile shows the name with a live dot when the project
is active and a star when it is a favourite, chips (ai-scrum version or "no ai-scrum", WSL), the
branch and **when the project was last worked on** ("3h ago"), the band line, a progress bar (the
running sprint, else milestones done/total) with the current milestone, and counts (cards, open
stories, unassigned ones). On hover: the **star**, **Open in VS Code**, **Open folder**.
*Needs me* is an open card that holds work, an active project that needs attention, or a scrum
attention flag; *Running* is a sprint or release check in progress; *Open* is active. With no
folder configured the view says so and offers the suggestions and "Choose folder...".

*Last worked on* comes from the session logs (§12): the newest record of any session whose folder
lies in the project, or a live session's last activity when that is newer. *Favourites* are the
app's own state (`favourites.json` in its data dir, by project key); a star is never written into
a project.

**Project page.** A click on a tile opens the page inside the window, with a back button. It
reads the project's detail (§4) when it opens and every 15 s while shown. The head - back button,
name, path and the actions - stays in place while the page scrolls.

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
| NEXT SPRINTS    S15 [next] M3 2 stories [031][033]     S16 M4 3 stories      |
| ROADMAP         v M1 Foundation   v M2 Board   (o) M3 Login [S14]   o M4 ... |
| STORIES         id   title             status       kind     deliv   sprint  |
|                 026  Login form        in-progress  feature  4/5    S14 run  |
|                 031  Rate limit        ready        debt     0/3    unassigned|
|                 All | Unassigned | In a sprint                  + 41 done     |
| SESSIONS        ● Fix login  working  2m  [Jump]                             |
+-----------------------------------------------------------------------------+
```

Where the sections stand follows the window's width:

| Window | Layout |
| --- | --- |
| 1680px and wider | Now, Waiting on you and Next sprints side by side; the roadmap beside the stories |
| 1180px to 1679px | Now and Waiting on you side by side; Next sprints above the roadmap, both beside the stories |
| narrower | one column: Now, Waiting on you, Next sprints, Roadmap, Stories |

"Now" keeps the same share of the width with two columns and with three.

- **Now:** the running sprint (phase strip, story in focus, time left), or the releasing sprint,
  or "No sprint running - next S10 planned"; the release verdict; attention reasons.
- **Waiting on you:** the project's open cards (kind, title, what it holds, age); a click goes to
  the Inbox with this project filtered and the card selected. None: "Nothing waits on you here."
- **Roadmap:** the phase, the milestones as a vertical timeline (done, current, planned), open
  topics under it.
- **Stories:** the open stories with status, kind, deliverables done/total and **the sprint each
  one is in** - or "unassigned", in amber. Filter: All, Unassigned, In a sprint. "+ N done"
  unfolds the finished ones, with a search. A click on any story opens its page (below).
- **Next sprints:** the planned sprints in their order, the first marked "next", each with its
  milestone, its story count and its stories as chips; four at first, "Show all" for the rest. The
  running sprint is not repeated here ("Now" shows it). A sprint that is done but not yet filed
  under `done/` closes the list. None planned: "No sprint is planned", with the number of open
  stories that are in no sprint.
- **Sessions:** an active project's live sessions, each with **Jump**.
- Without ai-scrum: the header, the sessions, and a note that ai-scrum is not set up here.
- **Storage:** what the project's ai-scrum files weigh, and the cleanup (§14).
- No button runs a command: the app cannot type into a session. **Open in VS Code** brings the
  project's window forward or starts VS Code on the folder (§10).

**Story page.** A click on a story - in the stories table, on a chip of a sprint, or among the
finished ones - opens the story inside the window, **under the project's head**: back button,
name, path, branch and the actions stay where they are on the project page. `Esc` (or the back
button) returns to the project page at the place it was scrolled to.

The story is not shown as its text. The parser (`parseStoryDetail` in scan.ts) reads the file
into its parts and the page lays them out:

- **Head:** id, title, and chips for status, kind, the sprint it is in (or "unassigned"), the
  change type and the number of linked prototypes; the result line of a finished story; meters
  for acceptance criteria and deliverables done of total; the commit, to copy.
- **Waiting on you:** the open cards that name this story; a click goes to the Inbox.
- **Sections:** the acceptance criteria as a checklist, each with the tests that prove it; the
  deliverables as a checklist; the plan, open questions and decisions as their own blocks; every
  other section of the file in its order. Lists, checkboxes, code and struck-through text keep
  their shape.
- **Design prototypes** of the story, to click through (§13).
- A finished story whose file was cleaned up (§14) still has a page: what its line in
  `done/INDEX.md` keeps, and a note that the full text is in the project's git history.

## 7. Main window

A frameless window with its own title bar (drag region, refresh, minimize, maximize, close),
default 1280 x 800, at least 980 x 620; its bounds and maximized state are remembered. On macOS
the title bar is the app's too, but the three window buttons are the system's (§5).

```
+----------------+------------------------------------------------------+
| [mark] Scrum   |  (drag region)                      [refresh] _ [] X |
|        Control +------------------------------------------------------+
|                |  View header: title, subtitle, toolbar               |
|  Inbox      4  |                                                      |
|  Active     3  |  View content                                        |
|  Projects  42  |                                                      |
|  Statistics    |                                                      |
|                |                                                      |
|  [update pill] |                                                      |
|  Settings      |                                                      |
|  v0.4.0        |                                                      |
+----------------+------------------------------------------------------+
```

The rail on the left has five views (`Ctrl+1` to `Ctrl+5`); the window opens on the one used last
(**Active** the first time), or on the one `--show <view>` / `CC_SHOW_WINDOW=<view>` names
(`inbox`, `active`, `projects`, `stats`, `settings`).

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
- **Statistics:** §12.
- **Settings:** one column in the middle of the view (at most 1040px wide), the section list on
  its left. Sections in this order. *Updates* (status, the switch, Check now, Install and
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

On macOS these are the system's plain notifications: title, text, and a click that brings the
project's window forward. The buttons inside a toast are a Windows feature (toast XML and the
`scrum-control://` scheme) and do not exist there.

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
- **macOS distribution:** a disk image per processor (`ScrumControl-<v>-arm64-mac.dmg` for Apple
  silicon, `ScrumControl-<v>-x64-mac.dmg` for Intel), to drag into Applications. There is no
  Apple developer account behind the app: it is signed ad hoc and not notarized. So macOS asks
  before the first start (System Settings -> Privacy & Security -> **Open Anyway**), and the
  system's own updater cannot be used.
- **Self-update on macOS** follows the same policy and the same settings, with an install of its
  own (`main/updater.ts`, `main/macInstall.ts`, `core/updates/macInstall.ts`):
  - *Find and download* is `electron-updater`'s `MacUpdater`: it reads `latest-mac.yml` from the
    latest release, takes the zip for this processor (`...-arm64-mac.zip` / `...-x64-mac.zip`),
    downloads it into the update cache and verifies its SHA-512.
  - *Its install is not used.* The library hands a download to Squirrel.Mac through a loopback
    server it starts for that. Squirrel only accepts an update signed with the same Developer ID
    as the running app, which an ad-hoc signature can never satisfy, and the app opens no
    listening socket. That one step is replaced by its announcement of the file
    (`replaceSquirrelStep`); a test reads the installed library and fails when the step moves.
  - *The app's own look at the file:* the zip's SHA-512 has to be one the release lists, before
    it is unpacked. `/usr/bin/ditto` unpacks it into a folder of its own in the cache
    (`staged-<v>`), and what came out has to be this app (the bundle identifier) in the version
    the release named. Nothing is replaced until then.
  - *The swap* happens after the app has quit, because an app cannot replace its own bundle
    while it runs: one fixed `/bin/sh` script, started detached, waits for the app's process to
    end, moves the old bundle aside, moves the new one in, and puts the old one back when that
    fails. Every path is an argument of the script, checked before, never part of its text.
    "Install and restart" starts the new version afterwards; an ordinary quit installs and
    leaves the app closed.
  - *Where it does not try:* an app started from the disk image or from the Downloads folder
    (macOS then runs a read-only copy), or in a folder the user cannot change. Settings says to
    move the app to Applications; nothing is downloaded before that.
  - *When the swap fails* (macOS may refuse it: System Settings -> Privacy & Security -> App
    Management), the version that was there stays, and the next start says so once and offers
    the download page. The app never asks for more rights and removes no quarantine flag.
  - Because each build carries its own ad-hoc signature, macOS may ask again after an update for
    what it had allowed before (a folder under Documents or Desktop, notifications).
- **Release lane** (in this repository's `.github/workflows/`): on push to `main` touching
  `apps/scrum-control/**`, `plugins/scrum-cockpit/hooks/scan.ts` or
  `plugins/scrum-cockpit/types/index.d.ts`; Windows runner; bump from the Conventional-Commit
  subjects of commits touching those paths since the last `scrum-control-v*` tag; notes from
  `apps/scrum-control/CHANGELOG.md` `## Unreleased`; commits `chore(release): scrum-control
  <v> [skip ci]`, tags `scrum-control-v<v>`, checks `latest.yml` against the installer it built,
  and creates the GitHub release **as a draft** with the installer, its `.blockmap`, `latest.yml`
  and `SHA256SUMS.txt`. A second job on a macOS runner checks out the tag, builds both disk
  images and both zips in one run, checks `latest-mac.yml` and the signatures, adds them (with the
  zips' `.blockmap` files and their lines in `SHA256SUMS.txt`) and only then publishes the release
  and marks it latest. So the latest release always has `latest.yml` and `latest-mac.yml`, and no
  installed app is offered a version before its files are there; if the macOS job fails, the
  release stays a draft and re-running that job finishes it. Shares the concurrency group of the
  plugin release so the two never push at once. With no tag yet, the first releasable push ships
  `package.json`'s version (`0.1.0`); a `workflow_dispatch` input `version` does the same by hand.
- **PR lane:** on PRs and pushes touching the same paths: `npm ci`, typecheck, `npm test`, the
  Windows package; and on a macOS runner the Mac-specific tests, the build, and an unpacked
  package for both processors whose ad-hoc signatures are verified.

## 10. Not in scope

- Typing into a session, running a workflow step or a git command, approving permissions,
  starting or stopping sessions or sprints.
- Changing a project beyond a card's answer (§11), a new intake file for a released idea and its `column:` line (§15) and
  the cleanup the owner asks for, which moves history to the bin (§14); writing into Claude Code's state.
- Starting a program other than VS Code: **Open in VS Code** starts VS Code on a project folder
  (`Code.exe`, else Insiders, else the `vscode://` link; on macOS `/usr/bin/open -b` with VS
  Code's bundle id, else Insiders, else VSCodium, else the link) and nothing else; it is in
  scope. Apart from that the app runs only what it needs to see and to be seen - the process
  table and `open` for a jump (§2), the WSL probes - and, on macOS, `ditto` and the swap script
  of its own update (§9).
- Showing a prototype with the network: a prototype's page is shown offline (§13).
- Network beyond the update check (on by default, can be turned off), the opt-in exact-context-window lookup and the opt-in bridge to the owner's kingdom (§15).
- Statistics beyond the owner's own machine and own logs: no cost in USD, no comparison with
  anyone, no export.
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
- **The card write.** `src/main/cards.ts` writes a card's answer into a project (the other write is
  the intake file of §15). The window
  names a card by project key and id, never by a path. The file is read again right before the write:
  a card that was answered, closed or moved in the meantime is refused, not overwritten. The path
  must stay inside the project root and be named `A<NNN>….md`. The text transform is scan.ts's
  (`withCardAnswer`, `withoutCardAnswer`), which keeps every other byte of the file. Nothing else
  is written: no story, no other file, no commit, no git command. The next workflow command reads
  the answer, acts on it and closes the card.
- **The court's answer.** When the King answers a plan question at the court (§15), the bridge hands the
  answer to `answerFromCourt` in the same module, which goes through `answerCard`, so there is still one write
  path. The card is found by listing the project's asks folder for the id the court named, which must be
  `A` and digits (never a path from the court); a card that is answered, closed or in `done/` is never
  rewritten and counts as done. The answer is confirmed to the court once (`POST /api/bridge/answers/confirm`)
  after the write or after finding the card already answered; an unknown card is not confirmed and Settings
  names it.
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

## 12. Statistics — what the session logs say

A view for the owner's own information: how much was worked on which project, when, and with
which model. Everything in it is read from the Claude Code session logs that are already on the
machine; nothing is sent anywhere and nothing is written into a project or into Claude Code's
state.

```
+--------------------------------------------------------------------------------+
| Statistics   From your session logs - 847 sessions     [Time|Sessions|Prompts|  |
|                                                         Tokens] [7|30|90|All]   |
+--------------------------------------------------------------------------------+
| Active time | Active days | Projects | Sessions | Prompts | Output tokens       |
+--------------------------------------------------------------------------------+
| PROJECTS      ( ring )      ■ claude       ▓▓▓▓▓▓▓▓▓▓   41h 20m   46%           |
|               89h 30m       ■ Hantsch-MMO  ▓▓▓▓▓        22h 05m   25%           |
|               active time   ■ tools        ▓▓            9h 10m   10%   ...     |
+--------------------------------------------------------------------------------+
| OVER TIME     ■ claude ■ Hantsch-MMO ■ tools ■ Other                            |
|  6h |        ▇                                                                 |
|  3h |  ▅ ▃   █ ▆     ▂ ▇ ▅                    (one column per day, stacked)     |
+---------------------------------------+----------------------------------------+
| WHEN YOU WORK  Mon ░░▒▒▓▓██▓▒░        | MODELS  opus-5-5   ▓▓▓▓▓▓▓  12.4M  71%  |
|  (weekday x hour of the day)          |         haiku-5-5  ▓▓        3.1M  18%  |
+---------------------------------------+----------------------------------------+
```

**Choices.** One row on top applies to everything below it: the measure (*Time*, *Sessions*,
*Prompts*, *Tokens*) and the range (7, 30, 90 days, all time). Both are remembered.

**What is shown.**

- **Figures:** active time - time on the clock in which at least one session was at work, and
  under it each project's own time added up when projects were at work side by side - active days
  (of the range, and the longest run of days in a row), projects, sessions (per active day),
  prompts (per session), output tokens (with the model that wrote most of them).
- **Projects:** a ring of the five largest projects and "Other", and beside it every project as
  a ranked row with a bar, its value and its share. The rows are the table of the ring. A row
  opens the project's page when the app knows the project.
- **Over time:** one column per day (per week beyond 92 days, per month beyond two years),
  stacked by the same projects in the same colours; every day of the range is drawn, the empty
  ones too. The column with the most is named in the card's head, and pointing at a column names
  its day, its total and each project's part. With the measure *Time* a column is project time,
  so a day on which several projects ran side by side can be taller than 24 hours.
- **When you work:** active time (on the clock) by weekday and hour of the day, one hue from
  faint to full; the busiest hour is named, and pointing at a cell reads it out.
- **Models:** output tokens per model.

In a window of 1600px and wider the two small cards stand in a column beside the two large ones;
below that they share a row under them, and below 1180px every card has a row of its own.

**Colour.** A project's colour is one of eight (`--series-1..8`), assigned by the project's
all-time rank by active time, so it stays the same through every range and measure. More than
eight are never drawn: a chart names five projects and "Other". Names and numbers are always in
the text colours with the colour as a mark beside them, so nothing depends on telling two hues
apart. `test/unit/chartPalette.test.ts` recomputes the contrast of the series against the card.

**Where the numbers come from** (`core/activity`). Every session's own log
(`<claude home>/projects/<folder>/<session>.jsonl`) of every Claude home in use - Windows and the
running WSL distros (§2) - is read; the subagent logs below them are not. Per session the app
keeps only:

| Kept | From |
| --- | --- |
| the folder the session started in | the first record that names a `cwd`, in its Windows spelling |
| the stretches it was at work | the times of its `user` and `assistant` records: a record within 5 minutes of the one before continues a stretch (30 minutes while a tool call waits for its result), a longer silence ends it; a `turn_duration` record covers its whole turn |
| prompts per day | `user` records a human sent (no tool results, no subagent tasks, no injected records) |
| output tokens per day and model | `message.usage.output_tokens`, each answer counted once although it is written as several records |

No prompt, no answer and no tool output is kept. A session belongs to the known project (§3) its
folder lies in - the deepest one - or, outside every known project, is a project of its own
folder. Days and hours are local time; a session counts on the day it started.

**Two kinds of time.** *Project time* is counted once per project: two sessions of one project
at work at the same moment are one stretch, two projects at the same moment are two. The ring,
the ranked list and the columns show it, because the question there is what each project got.
*Active time* is time on the clock: a moment counts once, however many projects were at work in
it. The figure on top and the week grid show it, so neither can claim more than 24 hours of a day.

**Active time is not time at the desk.** It measures how long Claude Code was at work for the
owner, pauses of up to five minutes bridged. The view says so under the charts.

**Reading and caching.** The first pass reads every log, in the background, after the
repository's first scan; the view shows "Reading your session logs... n of m" until it is done,
and the Projects view fills in "last worked on" as it goes. What a log was reduced to is kept in
`activity.json` in the app's data dir together with how far the log was read, so every later pass
reads only what was added to a log since - a log is append-only; one that got shorter is read
again from its start. Passes run at start, every ten minutes, after a turn or a session ended
(at most once a minute), and when the Projects or the Statistics view opens (at most every 30 s).
The logs of a WSL distro that is not running stay in the cache untouched; they are never the
reason to start it.

**`activity.json` is the history.** Claude Code removes a session log some time after its last
use (30 days unless `cleanupPeriodDays` says otherwise), so on the first start the statistics
reach back about a month. What a log was reduced to is kept after the log is gone - from then on
the history grows with every week the app is in use, and the ranges *90 days* and *All time* show
more than the logs still hold. A log that cannot be read right now leaves its session as it was.
Deleting `activity.json` costs one full read and everything older than the logs that are left.

## 13. Design prototypes at the story

A design prototype is a folder of static pages in the project's prototypes folder (the profile's
`prototypes-path`, `docs/prototypes` without the key; the format is ai-scrum's and is described
in the project's `requirements/README.md`). scan.ts knows the format (`scanPrototypes`,
`storyPrototypeRefs`); a prototype belongs to a story when one of these names the other:

| Where | What |
| --- | --- |
| the story's frontmatter | `prototypes: settings, checkout-flow` |
| the story's text | a path into the prototypes folder |
| the prototype's record (`README.md` in its folder) | `stories: 042, 051` |

On the story page (§6) each linked prototype is a card with its title and status, its pages as
tabs, the page itself in a frame to click through, a larger view, and **Open outside**, which
opens the page's file with the system's default app for it - the browser.

```
+ Design prototypes ----------------------------------------------------------+
| Settings rebuild  [draft]              [index] [dialog] [empty]   [ ] [->]  |
| +-------------------------------------------------------------------------+ |
| |                     (the prototype's page, live)                        | |
| +-------------------------------------------------------------------------+ |
+-----------------------------------------------------------------------------+
```

**The frame is a stranger in the window.** A prototype is code from a project, so it gets nothing
of the app:

- The page is served under a scheme of its own, `scrum-proto://<token>/<prototype>/<page>`
  (`core/prototypes/server.ts`, `main/prototypes.ts`). The token stands for one prototypes
  folder and is handed out by main; the renderer never names a path, and a page cannot name
  another project's folder. Only files inside that folder are read, only static types (pages,
  styles, scripts, images, fonts), nothing larger than 32 MB.
- It runs in a sandboxed `<iframe>` - the only one in the renderer - without the app's API, and
  on another origin than the window, so it cannot read the app.
- **Offline.** Every answer carries a content policy that keeps the page to its own scheme:
  what it would load from the network is refused, and a link out of the prototype is not
  followed. The frame then returns to the page it was on, with a note that names where the link
  went; "Open outside" shows the page in the browser, where its links work.
- The app writes nothing into a prototype and starts nothing for it. A prototype that needs a
  build step or a server shows what its files are without it.

## 14. Storage and cleanup

ai-scrum keeps every finished story, what every finished sprint left behind, every closed card
and every prototype. The project page (§6) has a **Storage** section that says what that
weighs, and the tiles of the Projects view carry the total.

**What is measured** (`scanFootprint` in scan.ts, from a tree read of the four folders): stories,
sprints, cards and prototypes, each with its size, its number of files, and the part of it that
is **history** - what a cleanup may take:

| Kind | History | What stays |
| --- | --- | --- |
| Stories | the files of finished stories under `done/` | `done/INDEX.md`: ids, titles and results; open stories |
| Sprints | what a finished sprint left beside its `sprint.md` | every `sprint.md`; the newest finished sprint, whole |
| Cards | closed cards | open cards; the closed card with the highest id |
| Prototypes | a prototype whose record says `stopped`, or whose stories are all finished | every other prototype |

The newest finished sprint stays whole because `/roadmap check` reads its review, and the
highest card because the next card is numbered above it. Counts and numbering do not change:
story ids come from the index and the open stories.

**Cleaning up is the owner's act.** Nothing is ever removed by itself, on a schedule or at a
size. "Clean up..." opens a dialog: tick the kinds, choose an age (any, 30, 90, 180 days, a
year - measured from when an item was last written), and the dialog lists what would go and how
much that frees. Only then does a button remove it.

- **Into the bin.** Items are moved to the Recycle Bin (the Trash on macOS), never unlinked. A
  project on a network or WSL path has no bin; there the cleanup is refused rather than made
  final.
- **Not while work runs.** While a sprint or a release check runs in the project, or a session
  is working in it, the cleanup is refused: their steps read these files.
- **Main decides what goes** (`main/cleanup.ts`, `core/repository/cleanupSelect.ts`). The
  renderer names kinds and an age, never a path. Main reads the project again for the call,
  selects from that read, resolves every path inside the project root and refuses one that
  would leave it.
- **Git keeps the text.** The app commits nothing and runs no git command. The removal shows up
  as deleted files in the project's git state; once the owner commits it, the full text is in
  the history (`git log --diff-filter=D -- <path>`). A cleaned-up story keeps its page (§6).
- **One thing to keep:** the stories of a release that is not out yet. `/release-check` reads
  the change type of each story finished since the last release tag; the dialog says so, and
  the release check names stories it could not read.

This is the only thing the app removes from a project. Besides it the app writes a card's answer
(§11), a new intake file (§15) and the court's `ORDER.md` (§15), and the `column:` line of an intake file it wrote (§15). `test/unit/boundaries.test.ts` pins each to its one file.

## 15. The bridge to the court

The owner's kingdom (the T&T Kingdom court) keeps a register of his projects so that its
Projektmeister knows where each stands. Scrum Control is the PC end of that bridge. It is the
app's **third outbound request** (after the update check and the context-window lookup), and the
only one that carries the owner's own data, so it is built to send as little as possible.

**The rules.** The PC connects outwards; the court never connects in, and the one answer the app acts on is
the list of ideas the owner released (below); every other answer is read for a status line. The bridge is off until the owner switches it on in
Settings → Court bridge, needs an address and a key, and reports no project until the owner ticks
it; a project can also be marked sensitive. Both marks are set there or on the project's page
(the `kingdom` chip in its head opens them with the status and the time of the last report), and a
ticked project carries a `kingdom` chip on its tile (`- sensitive` when marked so). Projects shows
none of it while the bridge is off. Ticks, marks and the address live in the app's data dir
(`bridge.json`) and are never written to a project. Which projects exist to tick is the
repository's list (the development folders), so a project outside them cannot be reported.

**What is sent, and what never is.** A report is JSON of the contract version the Kingdom's
`packages/shared/src/bridge/bridge.ts` defines (`core/bridge/contract.ts` exists twice byte for byte; the Kingdom is
the source of truth, both tests pin its sha256, and `test/fixtures/bridge/` holds copies of its example payloads). Per ticked
project: a key (the folder name as a slug, with a short hash of the path only where two folders
share a name), the folder name, the sensitive mark, stage, current milestone, the sprints (id,
title, status, stories done and total), the open stories (id, title, status), the cards (id,
kind, title, whether work waits on it), the tech-debt count, the release verdict and when the PC
read the project. Never: a path of the PC, code, a story's text (requirement, criteria), a card's
text, a session or its transcript, a branch, a user name. The optional `intake` list (id, status and story of each item
in the project's intake folder, the fates `taken` and `dropped` first) is sent for a project whose
ai-scrum knows the intake (its folder holds the README that `/ai-scrum:setup` writes), and left out
for one that does not. Contract version 2 adds, per intake item, `stories` (id, title, status, sprint,
`doneOn`; up to 20 per idea, the not-done first) and, per project, `lastRelease` (version, date); still
no code, no path and no story text beyond id and title. Contract version 3 adds the court's column of an idea (`konzept` or `bereit`). The court accepts versions 1, 2 and 3. A story
counts as released when its sprint was done on or before the last release date, judged by the
contract's `isStoryReleased`; no release script is changed. The project page shows each taken idea
with its stories and "n of m done". `core/bridge/report.ts` builds the
report as a pure function from the parser's `Snapshot`, picking each field by name, and a test
compares its output with the Kingdom's example payload and its keys with the allowed list.

**When.** When the report changed (any difference in its fields except the time the PC read the
project), a few seconds after the repository scan that showed it, and in any case every 5 minutes
(a constant, not a setting) while the app runs. Nothing is sent before the first complete scan, so
a half-read list never reaches the court. If everything was unticked after a report had arrived, one
empty report tells the court so. A failure (unreachable, key refused, contract refused) changes
nothing on the PC but the status line in Settings; the next try follows after 30 seconds, doubling
up to 15 minutes, and a change in Settings ends the wait.

**The key** is kept only encrypted by the operating system's protected storage (Electron
`safeStorage`: DPAPI on Windows, the keychain on macOS). Without it a key is refused rather than
kept in the clear. It is never shown again, never sent to the renderer and in no log or message; it
travels in one `Authorization: Bearer` header to the one configured address.

**HTTPS.** The request uses Chromium's network stack (`net.fetch`), which trusts the operating
system's certificate store, so a kingdom with its own certificate authority works once the owner
has installed that CA on the PC. There is no certificate setting and no way to switch checks off;
redirects are refused, so an answer cannot lead the key to another address. Plain `http` is
accepted for a kingdom on the home network; then the key travels unencrypted inside it, which the
owner chooses by typing the address.

**Ideas into the intake.** The King releases an idea for a project at the court (a conversation
in the Kingdom's Projekte window); the PC is where it becomes a file. After each report that arrived
(so every 5 minutes, and a few seconds after a change) and when the owner presses **Fetch ideas
now** in Settings, the app asks the court for the ideas released for the projects its latest report
named (`GET /api/bridge/ideas`). For each idea of a project that is ticked here it writes one new
file into the project's intake folder (the profile's `intake-path`, `docs/intake` without the key) and
then confirms it (`POST /api/bridge/ideas/confirm` with the file's path relative to the project). The
file's name and text are the parser's `intakeFile` (the name comes from the idea's id alone, and is
letters, digits and dashes); the intake item's id is the idea's id, which is how the court matches it
later. `main/intake.ts` is the one module that writes it. It creates the file exclusively (an
existing file is never rewritten or touched), only in a folder that already exists and holds
ai-scrum's README (a project whose ai-scrum does not know the intake gets nothing; the idea stays
released at court and Settings names the project and the reason), resolved inside the project with
symlinks followed. It never makes a folder, never commits, never runs git and never removes an intake file and
changes one only as the column rule below says. An idea whose file exists already is confirmed without a write. A confirmation
that fails is tried again after a growing pause; the court lists the idea again, the file is found and
nothing is written twice. Each idea is checked field by field before anything is written, and at most
50 are taken per fetch. There is no toast and no second click: the owner clicked at court. The file
is an uncommitted change in the project until its next workflow run commits it (the intake is no
foreign change to that run); the app shows no label for it. The project page lists the open intake
items (title, source, date) and the project's tile carries their count.

**The column.** An intake file has an optional `column:` line, `konzept` or `bereit` (absent means
`bereit`). The court's Konzept ideas are written as `status: open`, `column: konzept`. When the King moves
such a card to Bereit, `main/intake.ts` `setIntakeColumn` rewrites only that `column:` line, and only of a file
the app wrote itself: the name `intakeFile` gives for the court id, a plain file (no link), the frontmatter id
matching, and a source starting `Kingdom,`. Nothing else in the file changes.

**The order of the ideas.** The court's answer also carries `order`: the King's order of each project's open
ideas (a court idea by its `idee-N` id, an idea file by its bare slug). After the ideas are written,
`main/intake.ts` `writeOrder` rewrites only `<ideas-path>/ORDER.md` of each ticked project in it: a header that
says it is the court's, then the ids as numbered lists under `## Bereit`, `## Konzept` and `## Offen` (numbering runs on across them); an old court's order, without columns, stays one plain list. Ids the court marks umgesetzt or abgenommen are left out. The folder must exist (never made), a link
or folder named `ORDER.md` is left alone, and a project without an `ideas-path` (`Snapshot.ideasFolder`, null)
gets nothing. `/roadmap plan` reads the file; ideas it does not name come after, by date.

**Plans and answers.** The report carries the result of a plan the PC ran for the court as `plans` (contract
version 3). The ideas answer also carries `answers`: the King's answers to plan questions, each for a card id
of a ticked project. `main/bridge.ts` writes each into its card as §11 says and confirms it with
`POST /api/bridge/answers/confirm` (project and card id); the realpath check of the asks folder is the one in
`main/projectFolder.ts`, shared with the intake. A confirmation that fails is retried with the ideas fetch.

**One module.** Only `main/bridge.ts` talks to the court; `test/unit/boundaries.test.ts` pins its
single request, the three URLs it builds, that only `main/intake.ts` writes an idea (and only after
the bridge resolved the project among the ticked ones), and that certificate checks are never
switched off anywhere.

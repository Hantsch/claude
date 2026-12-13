# Scrum Control

A desktop app for Windows and macOS - a window in the taskbar, or in the Dock - that is the
control for your projects: **what runs right now, what needs me, and where does every project of
my development folders stand.** Its **Inbox** is where you answer what a project asks of you.

It shows the [ai-scrum](../../plugins/ai-scrum/) state of each project - roadmap, stories, the
sprint each story is in, release verdict - next to the Claude Code sessions working in it. It is a
fork of [claude-control](https://github.com/Hantsch/claude-control) and runs side by side with it.

## At a glance

```
┌────────────────┬───────────────────────────────────────────────────────┐
│ Scrum Control  │  Projects     42 projects in 5 folders      [search]  │
│                │                                                       │
│ Inbox       4  │  claude                                               │
│ Active      3  │  ┌───────────────────┐ ┌───────────────────┐          │
│ Projects   42  │  │ ● ai-scrum  main  │ │ ◐ Hantsch-MMO     │          │
│ Statistics     │  │ S14 Build 4/12    │ │ S03 Refine 2/6    │          │
│                │  │ ▓▓▓▓▓░░░░░ M3     │ │ ⚠ stalled 18m     │          │
│ Settings       │  │ Open in VS Code   │ │ cards 1 · open 6  │          │
│ v0.4.0         │  └───────────────────┘ └───────────────────┘          │
└────────────────┴───────────────────────────────────────────────────────┘
```

| You want to … | Look at … |
| --- | --- |
| know what needs me | the count on the taskbar icon, and the **Inbox** |
| see what is running right now | **Active**: open VS Code windows and live sessions |
| see all my projects and where each stands | **Projects** |
| find the project I worked on last | **Projects** → Sort: *Last worked on* |
| keep the projects I care about together | **Projects** → the star on a tile, then the *Favourites* filter |
| see a project's next sprints, roadmap, stories and which sprint each story is in | **Projects** → the project |
| read a story - criteria, deliverables, plan - and click through its design prototype | **Projects** → the project → the story |
| see what a project's ai-scrum files weigh, and tidy up | **Projects** → the project → *Storage* → **Clean up...** |
| see how much I worked on which project, and when | **Statistics** |
| start working on a project | **Open in VS Code** (on the project's tile or page) |
| answer what a project asks | **Inbox** |
| tell the app where my projects live | **Settings** → *Project folders* |

Notifications (Windows toasts) tell you when a session finishes or is blocked on a permission, and when a sprint
starts, stalls, blocks, reaches review or gets a release verdict - each toggle is in Settings, and
the master switch under Settings → *Notifications* turns every toast off.

Claude Code in **WSL** is supported: running distros are detected, their sessions carry a `WSL`
badge, and a WSL session in `/mnt/c/dev/X` and a Windows session in `c:\dev\X` are the same
project. Stopped distros are never touched, so nothing is booted by looking.

On a **Mac** the app sees the Claude Code sessions of that Mac - in VS Code, in a terminal, and
those the Claude desktop app runs - through the same files. [What differs there](#macos) is
short.

## Install

### Windows

1. Download `ScrumControl-Setup-<version>.exe` from the
   [latest release](https://github.com/Hantsch/claude/releases/latest) of this repository (tagged
   `scrum-control-v*`).
2. Run it. It installs for your user only — no admin rights — to `%LOCALAPPDATA%\Programs` or a
   folder you choose, adds Start menu and desktop shortcuts, and starts Scrum Control: a window in the taskbar, with its own icon. Closing the window quits the app; the shortcut `Ctrl+Alt+S` brings it back from anywhere.

The installer is **not code-signed**, so Windows SmartScreen shows *"Windows protected your PC"*.
Choose **More info** → **Run anyway**. Each release also ships a `SHA256SUMS.txt`:

```powershell
(Get-FileHash .\ScrumControl-Setup-0.1.0.exe -Algorithm SHA256).Hash
```

**Requirements:** Windows 10/11 and Claude Code with its state in `~/.claude` (or point the app at
another directory in Settings). The app bundles its own runtime; you do not need Node.

Settings live in `%APPDATA%\scrum-control\settings.json`. Uninstall from *Settings → Apps*; that
also removes the autostart entry and leaves your settings in place.

### macOS

1. Download the disk image for your Mac from the
   [latest release](https://github.com/Hantsch/claude/releases/latest):
   `ScrumControl-<version>-arm64-mac.dmg` for Apple silicon (M1 and later),
   `ScrumControl-<version>-x64-mac.dmg` for an Intel Mac.
2. Open it and drag **Scrum Control** into **Applications**. Start it from there - not from the
   disk image and not from Downloads: only there can it update itself.
3. The app is **not notarized** (no Apple developer account stands behind it), so macOS refuses
   the first start. Open *System Settings → Privacy & Security*, find the line about Scrum
   Control and choose **Open Anyway**. Or, in Terminal:

   ```sh
   xattr -dr com.apple.quarantine "/Applications/Scrum Control.app"
   ```

**Requirements:** macOS 12 or later and Claude Code with its state in `~/.claude`. Settings live
in `~/Library/Application Support/scrum-control/settings.json`. To uninstall, move the app to the
Trash.

| | On Windows | On a Mac |
| --- | --- | --- |
| what needs you | a count on the taskbar icon, which flashes | a badge on the Dock icon, which bounces once |
| shortcuts in the window | `Ctrl+1` … `Ctrl+5`, `Ctrl+F` | `Cmd+1` … `Cmd+5`, `Cmd+F` |
| **Jump** to a session | raises the window the session runs in | brings the app forward that hosts it: VS Code with the project's window, a terminal or the Claude app as a whole |
| notifications | toasts with buttons | plain notifications; a click opens the project |
| WSL | supported | - |

### Updates

On by default: once a day the app checks this repository's latest release, downloads the new
installer in the background (only the changed parts, when it can) and verifies its SHA-512. To
turn it off, switch off *Keep Scrum Control up to date* under Settings → Updates. Then:

| While Scrum Control runs | What happens |
| --- | --- |
| the download finishes | you are asked: **Install and restart** or **Later** |
| you chose Later | it installs quietly the next time Scrum Control quits |
| you want it now | Settings → Updates → *Install and restart*, or the update pill at the foot of the rail |

A failed check or download changes nothing; Settings → *About and diagnostics* shows why.

**On a Mac** the same happens without an installer: the new version is downloaded, verified and
unpacked, and takes the place of the old one when Scrum Control quits - "Install and restart"
starts it again, an ordinary quit leaves it closed. Three things to know:

- It only works for an app in Applications (or another folder you may change - without
  administrator rights that is the Applications folder in your home folder). Started from the
  disk image or from Downloads, Settings → Updates says to move it first.
- If macOS does not let Scrum Control replace itself, the old version stays and the next start
  says so. Allow it under *System Settings → Privacy & Security → App Management*, or install the
  new disk image by hand.
- After an update macOS may ask again for what you had allowed before (a folder under Documents
  or Desktop, notifications): without an Apple signature every version is a new app to it.

## Inbox

ai-scrum (4.15 and later) writes everything that waits on you as a card: one small file in the
project's `docs/asks/`. The Inbox lists the cards of every project in your folders and every open project, the ones that
hold work first, and shows the selected one in full: context, the options or the steps, evidence.

| You want to … | Do … |
| --- | --- |
| take the recommendation | **Enter** |
| pick another option | click it, or press its number |
| confirm a `do` or `look` card | tick the steps (their numbers), then **Done** or Enter |
| add a note, or answer in your own words | **N**, type; Enter sends the text, a number or Done sends it as a note |
| decide later | **Later** (L): hidden until tomorrow, in the app only |
| talk it through | **Discuss** (D): the project's VS Code window comes forward (or VS Code starts on the project), a line naming the card is in the clipboard |
| take an answer back | **Undo** (Z) |

An answer is written into the card's own file: `status: answered` and your choice under
`## Answer`. The next `/refine`, `/build`, `/sprint` or `/roadmap check` in that project reads it
and closes the card. Besides the cleanup you start yourself (see Projects), that file is the only
thing Scrum Control ever changes in a project.

## Projects

A **project** is a folder under one of your development folders that holds a `.git` or ai-scrum's
state. Tell the app where they live under Settings → *Project folders* (it suggests the folders of
your open projects while none is set). A folder inside a development folder that is not itself a
project is treated as a group, and the projects directly in it are listed under its name.

The view lists them as tiles with a search box, filters and an order:

| You want to … | Use … |
| --- | --- |
| see what needs you first | Sort: *Needs me first* (the default) |
| see what you worked on last | Sort: *Last worked on* - the tiles are listed under Today, Last 7 days, Last 30 days, Longer ago |
| keep a few projects at hand | the star on a tile (it appears when you point at the tile), then the *Favourites* filter |
| find one by name, branch, milestone or sprint | the search box (`/` or `Ctrl+F`) |

Every tile shows when the project was last worked on ("3h ago"). That comes from the Claude Code
session logs on your machine; the stars are kept by the app and never written into a project.

Each project opens on its own page: progress, what runs now, what waits on you, the next planned
sprints, the roadmap, the open stories with the sprint each one is in (or "unassigned"), and its
live sessions. The page's head stays in place while you scroll. **Open in VS Code** brings the
project's window forward, or starts VS Code on its folder. Without a Visual Studio Code
installation it falls back to the `vscode://` link.

### A story

A click on a story - in the stories table, in a sprint, or among the finished ones ("+ N done"
unfolds them, with a search) - opens it under the project's head, laid out instead of as text:

| Part | What it shows |
| --- | --- |
| head | id, title, status, kind, the sprint it is in, change type; a finished story's result; criteria and deliverables done of total |
| waiting on you | the open cards that name this story - a click goes to the Inbox |
| sections | acceptance criteria as a checklist with the tests that prove each; deliverables; plan; questions; decisions; whatever else the story holds |
| design prototypes | the prototypes linked to the story, to click through |

`Esc` goes back to where the project page was.

### Design prototypes

A prototype is a folder of static pages in the project's prototypes folder - `docs/prototypes`,
or what `prototypes-path` in the ai-scrum profile says. It shows up at a story when one names the
other:

| Link it … | Like this |
| --- | --- |
| in the story's frontmatter | `prototypes: settings, checkout-flow` |
| in the story's text | a path into the prototypes folder |
| in the prototype's `README.md` | `stories: 042, 051` |

On the story's page the prototype is live: its pages as tabs, links and scripts working, a larger
view, and **Open outside** for the browser. It is shown **offline** and apart from the app: a
page gets its own files and nothing from the network, and a link that leaves the prototype is
not followed (a note says where it went). `/refine` reads a story's prototypes too - see
ai-scrum's README.

### Storage and cleanup

ai-scrum keeps every finished story, sprint, card and prototype. The **Storage** section of a
project's page shows what that weighs, per kind, and each tile carries the total.

**Clean up...** is the only way anything goes, and it is yours to start:

1. Tick what to remove - finished stories, what finished sprints left beside their `sprint.md`,
   closed cards, prototypes of finished stories - and how old it has to be.
2. The dialog lists what would go and how much that frees.
3. Confirm. The files move to the Recycle Bin (the Trash on a Mac).

| What stays | Why |
| --- | --- |
| `done/INDEX.md`, every `sprint.md`, open stories, open cards | counts, numbering and the roadmap read them |
| the newest finished sprint, whole | `/roadmap check` reads its review |
| the full text of what you removed | it is in the project's git history once you commit the removal - the app commits nothing |

Nothing is cleaned up while a sprint or a release check runs, or on a network or WSL path (there
is no bin there). Keep the stories of a release that is not out yet: the release check reads
them.

## Statistics

For your own information: how much you worked on which project, on which days and at which hours.

| You want to … | Look at … |
| --- | --- |
| see which projects got how much of your time | *Projects*: the ring and the ranked list beside it |
| see how the work spread over the days | *Over time*: one column per day, coloured by project |
| see when in the week you work | *When you work*: weekday by hour of the day |
| see which models wrote how much | *Models* |
| count something other than time | the measure on top: Time, Sessions, Prompts, Tokens |
| look at another period | the range on top: 7, 30, 90 days, all time |

The numbers come from the Claude Code session logs that are already on your machine. Scrum Control
reads times, counts and token numbers from them - never what was said - and keeps the result in
its own data folder (`activity.json`), so only the first start reads every log. Nothing is sent
anywhere.

- **Active time** is how long Claude Code was at work for you (pauses of up to five minutes are
  bridged), not hours at the desk. It is time on the clock: an hour in which three projects ran
  side by side is one hour.
- **Project time** - the ring, the list and the columns - is each project's own time, so that same
  hour counts for each of the three. That is why a day's column can be taller than 24 hours.
- **How far back it goes:** Claude Code removes session logs after about 30 days, so the first
  start shows about a month. Scrum Control keeps the numbers of a log after the log is gone, so
  the history grows from then on. Deleting `activity.json` resets it to what the logs still hold.

## Settings

| Section | What is in it |
| --- | --- |
| Updates | status, the update switch, check now, install and restart |
| General | start with Windows (minimized) - on a Mac: at login -, the global shortcut |
| Project folders | your development folders and the suggestions |
| Court bridge | the address of your kingdom, the key, the switch, which projects are reported and which are sensitive |
| Notifications | the master switch (every toast), session toasts, the seven sprint events |
| Sessions | what the Active view hides |
| Advanced | Claude data directory, WSL, work threshold, debounce, exact context windows online |
| About and diagnostics | detected roots, registered protocol, privacy, reset to defaults |

## Court bridge

Scrum Control can report the state of the projects you choose to your own kingdom (the T&T
Kingdom court), so its Projektmeister knows where they stand. The PC connects outwards; the
kingdom never connects to the PC, and the only answer it acts on is the list of ideas you released
there (see below).

1. In the kingdom, open Hofkanzlei, Bridge to the PC, and create a key. It is shown once.
2. In Scrum Control, Settings → Court bridge: enter the kingdom's address (like
   `https://kingdom.example:8420`) and paste the key. The key goes into the operating system's
   protected storage (Windows DPAPI, the macOS keychain) and is never shown again; without such
   storage it is refused.
3. Tick the projects that may be reported (none is ticked at first) and mark the sensitive ones,
   for example an employer's repository. Both choices stay on this computer. While the bridge is
   switched on, a ticked project shows a `kingdom` chip on its tile, and on its page the chip says when
   the last report arrived; a click on it opens the status and the same two switches.
4. Switch **Report to the kingdom** on. Nothing is sent while it is off.

**Ideas.** An idea the King or Queen releases at the court arrives in the project as one new file
in its intake folder (`docs/intake` unless the profile says otherwise), written at the next report
or when you press **Fetch ideas now** in Settings → Court bridge. Scrum Control only ever creates
that file: it never removes one and never commits it, and changes only the `column:` line of a file it wrote itself (a card moved from Konzept to Bereit); the project's next ai-scrum run
does. For a project whose profile names an `ideas-path`, it also writes the King's order of the
ideas into `ORDER.md` in that folder (that one file, rewritten whole, in the sections Bereit, Konzept and Offen, only where the folder exists). A project whose ai-scrum does not know the intake yet (run `/ai-scrum:setup` there) gets no
file, and Settings names it. The project page lists the ideas waiting, and the tile counts them; each idea you took shows its
stories and "n of m done".

Per ticked project the report holds its name, stage, milestone, sprints, story titles and
statuses, cards, tech debt and the release verdict; never a path, code, story text or session
data. For each idea the court released it also names the stories that came of it (id and title only)
and the date of the last release. A project with an `ideas-path` also reports its idea files: id,
title, date, stories and a summary (the first paragraph, at most 300 characters), never the rest
of the file. It is sent when the report changed and at least every 5 minutes while the app runs; a
failure shows its reason in Settings and is retried after a growing pause (30 seconds up to 15
minutes). For an `https` address the kingdom's own certificate authority must be installed in
this computer's certificate store (Windows: import the CA certificate into "Trusted Root
Certification Authorities"; the browser of your PC trusts it the same way). The app never
switches certificate checks off and has no setting for it.

## What it does not do

- Send prompts to sessions, approve permissions, start or stop sessions or sprints, or run any
  ai-scrum command or git command - it never writes into Claude Code's data, and into a project
  only the answer of a card (see Inbox) and, when you ticked it for the bridge, a new intake file (and its column line) for
  an idea released at your kingdom: no code, no story, no commit. The only program it starts
  is VS Code, on a project folder
- Remove anything by itself: finished work goes to the bin only when you start **Clean up...**
  and confirm what it lists (see Projects)
- Let a design prototype reach the network or the app: it is shown offline, in a frame of its own
- Show the cards of a project that is in none of your development folders and not open
- Expose anything over the network - no listening socket, no HTTP server, no telemetry. One
  request goes out by default: the daily update check against GitHub, which you can turn off under
  Settings → Updates. The exact-context-window lookup is off until you turn it on, and so is the
  bridge to your kingdom (see Court bridge): it reports only the projects you tick, only their
  state, to the one address you enter. Nothing else leaves this machine.
- Track cost in USD, or show your statistics to anyone but you
- See stopped WSL distros or remote (SSH/container) roots
- Support agents other than Claude Code

## Known limits

The toast buttons (Jump, Mute this session) relaunch the EXE path recorded in the Windows protocol
registry when the app last registered it. Moving or deleting that EXE breaks the buttons until the
app is started once from its new location. Settings → *About and diagnostics* shows the registered path.

**macOS** is new and was built without a Mac at hand - the automated build and the tests of its
update are what stand behind it so far. Known from the design:

- **Jump** brings an app forward, not a tab: one terminal tab, or one session inside the Claude
  desktop app, cannot be addressed from outside. macOS would allow more only with the
  Accessibility permission, which the app does not ask for.
- A session of the **Claude desktop app** appears when the Claude app records it in Claude
  Code's own files under `~/.claude`, like every other session. What it keeps elsewhere, Scrum
  Control does not read.
- **Start at login** is a login item; macOS may list an app without an Apple signature there
  and still not start it.
- The self-update replaces the app after it has quit. If macOS refuses that, see Updates above.

## Contributing

Building from source and the release process: [CONTRIBUTING.md](CONTRIBUTING.md). The design:
[docs/CONCEPT.md](docs/CONCEPT.md).

## License

MIT — see [LICENSE](LICENSE).

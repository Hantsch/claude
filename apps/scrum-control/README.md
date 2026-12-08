# Scrum Control

A Windows desktop app - a window in the taskbar - that is the control for your projects: **what
runs right now, what needs me, and where does every project of my development folders stand.** Its
**Inbox** is where you answer what a project asks of you.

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
| see how much I worked on which project, and when | **Statistics** |
| start working on a project | **Open in VS Code** (on the project's tile or page) |
| answer what a project asks | **Inbox** |
| tell the app where my projects live | **Settings** → *Project folders* |

Windows toasts tell you when a session finishes or is blocked on a permission, and when a sprint
starts, stalls, blocks, reaches review or gets a release verdict - each toggle is in Settings, and
the master switch under Settings → *Notifications* turns every toast off.

Claude Code in **WSL** is supported: running distros are detected, their sessions carry a `WSL`
badge, and a WSL session in `/mnt/c/dev/X` and a Windows session in `c:\dev\X` are the same
project. Stopped distros are never touched, so nothing is booted by looking.

## Install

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
and closes the card. That file is the only thing Scrum Control ever writes into a project.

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
| General | start with Windows (minimized), the global shortcut |
| Project folders | your development folders and the suggestions |
| Notifications | the master switch (every toast), session toasts, the seven sprint events |
| Sessions | what the Active view hides |
| Advanced | Claude data directory, WSL, work threshold, debounce, exact context windows online |
| About and diagnostics | detected roots, registered protocol, privacy, reset to defaults |

## What it does not do

- Send prompts to sessions, approve permissions, start or stop sessions or sprints, or run any
  ai-scrum command or git command - it never writes into Claude Code's data, and into a project
  only the answer of a card (see Inbox): no code, no story, no commit. The only program it starts
  is VS Code, on a project folder
- Show the cards of a project that is in none of your development folders and not open
- Expose anything over the network - no listening socket, no HTTP server, no telemetry. One
  request goes out by default: the daily update check against GitHub, which you can turn off under
  Settings → Updates. The exact-context-window lookup is off until you turn it on. Nothing else
  leaves this machine.
- Track cost in USD, or show your statistics to anyone but you
- See stopped WSL distros or remote (SSH/container) roots
- Support agents other than Claude Code

## Known limits

The toast buttons (Jump, Mute this session) relaunch the EXE path recorded in the Windows protocol
registry when the app last registered it. Moving or deleting that EXE breaks the buttons until the
app is started once from its new location. Settings → *About and diagnostics* shows the registered path.

## Contributing

Building from source and the release process: [CONTRIBUTING.md](CONTRIBUTING.md). The design:
[docs/CONCEPT.md](docs/CONCEPT.md).

## License

MIT — see [LICENSE](LICENSE).

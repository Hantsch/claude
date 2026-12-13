# Changelog

All notable changes to Scrum Control. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[semver](https://semver.org/). Scrum Control was forked from claude-control 1.1.1 and starts
its own version history here. Notes for the next release go under `## Unreleased` - the release
workflow refuses to publish while that section is empty, and promotes it to the new version
section on release.

## Unreleased

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

## 0.9.0 — 2026-12-13

- **Konzept cards reach the project with their column.** An idea the court holds as a Konzept card is
  written into the intake as `status: open` with `column: konzept`; when the King moves it to Bereit, the
  app rewrites only that `column:` line, and only of an intake file it wrote itself. `ORDER.md` now has the
  sections `## Bereit`, `## Konzept` and `## Offen` (an old court's order stays a plain list; ideas the
  court marks umgesetzt or abgenommen are left out), and the parser reads it. Bridge contract version 3.
- **The court's answer reaches the card.** A plan question the King answers at the court is written into
  the found card (`A<number>`, still open) of the project and confirmed once; the plan's result rides in the report.

## 0.8.1 — 2026-12-13

- **"Shipped" no longer counts a sprint done after the release of the same day.** The report to
  the court carries the clock time of a sprint's end and of the last release (from the changelog
  heading, else from the release tag written that day), and the court compares them exactly. Needs
  the court's matching version first: an older court refuses a report with clock times.

## 0.8.0 — 2026-12-12

- **Ideas show their stories.** A taken idea on a project's page lists the stories that came of it
  and "n of m done"; the report to the court carries those story ids and titles (no story text)
  and the date of the last release, so the court can tell which ideas have shipped.
- **The court's order of the ideas, as a file.** For a ticked project whose profile names an
  `ideas-path`, the app writes the King's order of its ideas into `ORDER.md` in that folder: that one
  file, rewritten whole, only where the folder already exists. It is the third thing the app writes
  into a project; `/roadmap plan` reads it.
- **The report names the project's idea files.** With an `ideas-path`, the report to the court also
  carries each idea file's id, title, date, stories and a summary (its first paragraph, at most 300
  characters) - never the rest of the file or its path. A project without the key sends none.

## 0.7.0 — 2026-12-11

- **The kingdom in Projects.** While the court bridge is switched on, a project that is ticked for
  it carries a `kingdom` chip on its tile (`kingdom - sensitive` when marked so). On a project's
  page the chip says when the last report arrived (`kingdom - 2m ago`, or `waiting`, `failing`,
  `not reported`) and opens a panel
  with the status, the last failure and the same two switches as Settings: report to the kingdom,
  and sensitive.
- **The page's chip line stays put.** The line with the branch, version and status chips is part
  of a project page's head now and no longer scrolls away.

## 0.6.0 — 2026-12-11

- **Court bridge.** Scrum Control can report the projects you tick to your own kingdom, so its
  Projektmeister knows where they stand. Settings → Court bridge: the kingdom's address, the key
  (kept in the system's protected storage, never shown again), a switch that is off until you turn
  it on, and per project a tick (none at first) and a sensitive mark. A report holds only a
  project's name, stage, milestone, sprints, story titles and statuses, cards, tech debt and
  release verdict; never a path, code or story text. It goes out when something changed and at
  least every 5 minutes; a failure shows its reason and is retried with a growing pause. For
  `https` the kingdom's CA must be installed in the PC's certificate store; certificate checks are
  never switched off. This is the app's third request, and off until you switch it on.
- **Ideas from the kingdom.** An idea the King or Queen releases at the court for a project you
  ticked arrives as one new file in that project's intake folder (`docs/intake` unless the profile
  says otherwise): fetched with every report and with **Fetch ideas now** in Settings, then
  confirmed to the court. The app only creates that file - never overwrites, changes or removes one,
  never commits - and only where the project's ai-scrum already has the intake (otherwise Settings
  names the project and the idea waits at court). The project page lists the ideas waiting (title,
  source, date), its tile counts them, and the report now carries each project's intake items with
  their status and story, so the court sees what became of an idea. The shared scan reads the
  intake folder (`Snapshot.intake`, `intakeFile`).

## 0.5.0 — 2026-12-09

- **Story page.** A click on a story - in the stories table, in a sprint, or among the finished
  ones, which now unfold with a search - opens the story in the window, under the project's
  head: status, result, progress of criteria and deliverables, and the sections laid out
  (criteria with their tests, deliverables, plan, questions, decisions) instead of plain text.
  `Esc` goes back to where the project page was.
- **Design prototypes at the story.** A prototype in the project's prototypes folder
  (`prototypes-path`, default `docs/prototypes`) that the story names is shown on the story's
  page, to click through, with its pages as tabs, a larger view and "Open outside". Prototypes
  are shown offline: a page gets its own files and nothing from the network.
- **Storage and cleanup.** The project page and the tiles show what a project's ai-scrum files
  weigh. "Clean up..." moves finished work you tick (finished stories, what finished sprints
  left beside their `sprint.md`, closed cards, prototypes of finished stories), by age, to the
  Recycle Bin (the Trash on a Mac) - never by itself, never while a sprint or release check runs. Counts and
  numbering stay; the full text stays in the project's git history once you commit the removal.
- **Scrum Control for macOS.** Every release now also carries a disk image for Apple silicon
  (`...-arm64-mac.dmg`) and for Intel Macs (`...-x64-mac.dmg`). The app is not notarized: allow
  the first start under System Settings → Privacy & Security → **Open Anyway**. The count of
  what needs you is the Dock icon's badge, the window has the system's own buttons, and the
  shortcuts take `Cmd` instead of `Ctrl`.
- **macOS: the app keeps itself up to date**, like on Windows: the new version is downloaded,
  verified and takes the old one's place when the app quits or on "Install and restart". Keep
  the app in Applications for that. If macOS does not allow the replacement, the old version
  stays and the next start says so.
- **macOS: Jump brings the app forward that hosts a session** - VS Code with the project's
  window, a terminal, or the Claude desktop app. One terminal tab or one session inside the
  Claude app cannot be picked from outside; the message says so. **Open in VS Code** works on a
  Mac as well.
- A release is now published only once the files of both systems are attached, so no installed
  app is offered a version before its download is there.

## 0.4.0 — 2026-12-08

- **Scrum Control is now a window in the taskbar instead of a tray icon.** A frameless window with
  its own title bar, a new look and a navigation rail on the left. Closing the window quits the
  app. The count of what needs you - open cards that hold work and projects that need attention -
  sits on the taskbar icon, which flashes when it rises while the window is in the background.
  The global shortcut (`Ctrl+Alt+S`) brings the window forward.
- **New Projects view:** every project of your development folders (Settings → Project folders),
  with search and filters. Each project opens on its own page - progress, what waits on you, the
  roadmap, the stories with the sprint each one is in, and the sprints.
- **Open in VS Code** from any project: brings its window forward, or starts VS Code on the
  folder.
- The Inbox now covers the cards of every project in your folders, not only the open ones. Discuss
  starts VS Code when the project has no open window.
- "Projects" (open windows and live sessions) is now **Active**, and shows a project's live
  sessions with Jump.
- **New Statistics view** (`Ctrl+4`; Settings is now `Ctrl+5`): how much you worked on which
  project - a ring with a ranked list - the work per day coloured by project, when in the week you
  work, and the models. Choose the measure (time, sessions, prompts, tokens) and the range (7, 30,
  90 days, all time). The numbers come from the Claude Code session logs on your machine: only
  times, counts and token numbers are read, never what was said, and nothing leaves the machine.
  The first start reads every log once, in the background. Claude Code removes its logs after
  about 30 days, so the view starts with about a month and keeps the numbers from then on.
- **Projects: sort and favourites.** Sort the tiles by *Needs me first*, *Last worked on* or
  *Name*; every tile shows when the project was last worked on. Star a project (the star appears
  when you point at its tile, and sits in the page's head) and use the new *Favourites* filter.
  The search box is larger and grows with the window, and the head with search and filters stays
  in place while you scroll.
- **Project page:** the head stays in place while you scroll. "Sprints" is now **Next sprints** -
  the planned sprints in their order, the first marked "next" - and moved up: beside "Waiting on
  you" in a wide window, above the roadmap otherwise.
- Settings are grouped into sections; Updates come first. In a wide window they sit in the middle
  instead of at the left edge.
- The notifications master switch now silences the sprint toasts too, not only the session
  toasts.
- **Updates are on by default.** An install that still had the old default (off) is switched on
  once - turn it off under Settings → Updates.
- Removed: the tray icon and its popover, the Sessions tab, the History tab and the session detail
  window.
- New app icon.

## 0.3.0 — 2026-12-08

- **Inbox: answer what a project asks of you.** A new first tab in the main window lists the
  cards ai-scrum (4.15 and later) writes for everything that waits on you - a decision, a manual
  check, a merge - across all open projects, the ones that hold work first. The selected card
  shows its context, its options or steps, and its evidence; a screenshot opens larger inside the
  window. The tab shows the count of open cards, and next to it, in amber and from every tab, how
  many of them hold work.
- **One key answers a card.** Enter takes the recommendation or says Done, a number picks an
  option or ticks a step, N adds a note or your own answer, L snoozes a card until tomorrow (in
  the app only), D brings the project's VS Code window forward with a line naming the card in the
  clipboard, Z takes the last answer back.
- **The app now writes into a project, and only this:** your answer goes into the card's own
  file, `status: answered` and your choice under `## Answer`. The next `/refine`, `/build`,
  `/sprint` or `/roadmap check` reads it and closes the card. No code, story or other file is
  touched, nothing is committed, and Claude Code's data stays untouched as before.
- A change to a card refreshes the project at once: the cards folder is watched like the sprints
  folder.
- Not yet: cards of a project with no open VS Code window and no live session, and whether a
  card is committed.

## 0.2.0 — 2026-11-18

- **Ships as an installer instead of a portable EXE.** `ScrumControl-Setup-<version>.exe` installs
  for your user only (no admin rights), to `%LOCALAPPDATA%\Programs` or a folder you choose, with
  Start menu and desktop shortcuts and an entry in *Apps & features*. Uninstalling also removes the
  autostart entry and the toast-button registration. Autostart and toast buttons now point at a
  stable path instead of the portable build's temporary unpack folder.
- **Updates through the installer.** With *Check for updates* on, Scrum Control checks once a day,
  downloads only the changed parts of the new installer in the background and verifies it. When
  the download finishes you are asked to *Install and restart*; choose Later and it installs
  quietly the next time Scrum Control quits. Settings gains *Check now* and *Install and restart*,
  the tray menu *Restart to install vX.Y.Z* while an update is waiting.

## 0.1.0 — 2026-11-18

- New app icon: Scrum Control has its own icon instead of the one inherited from claude-control.

- **A sprint and project overview across everything you have open.** Scrum Control shows, per
  project, whether an ai-scrum sprint is running, which story it is on and how far along it is,
  for every open VS Code window and every WSL session on the machine, in one place in the tray.
- **A tray icon that tells sprints from sessions.** A thin ring while no sprint runs, a disc with a
  white core while one does, an amber notched disc when a project needs you (a stalled sprint or a
  session waiting for an answer); the badge counts those
  projects and the tooltip lists the running sprints. Right-click lists the projects - choosing
  one brings its VS Code window forward - and the app's own entries, no sessions.
- **A popover of projects, not sessions.** Left-click shows the scrum projects first, one compact
  line each — the sprint's six phases by name, done ones ticked and the current one highlighted
  with, in Build, the stories done (`S23 ✓Cla ✓Ref [Build 4/6] Gate Rev Rel`), session counts, a
  `WSL` badge, a stalled sprint in amber — and every other open window or session folder below. A row unfolds into the story in
  focus with its deliverables done (`1/4 deliverables`), its sessions and a short scrum block
  (milestone, tech debt, architect). **Open window**, a clearly marked button on every row,
  brings the project's VS Code window forward.
- **A Projects tab in the main window.** Every open VS Code window is listed - ai-scrum projects
  first, all other folders under Other, with or without a Claude session; a window whose folder
  never had a Claude session is found through the folders VS Code itself records. One compact row
  per project across the full width - sprint, progress, goal, release verdict, tech debt, architect,
  sessions, trail age - lined up in columns, and under it, while a sprint runs, the phase stepper
  and, in Build, every story as a chip; a click unfolds it into the cockpit's rows (phase, release verdict, tech debt and
  architect against their limits, backlog, next sprint) and, while a sprint runs, its phase
  stepper, story chips, the story in focus and the time left. Expand all / Collapse all, and the
  unfolded rows are remembered.
  Settings gain the WSL switch and a toggle per scrum notification.
- **Notifications for the scrum events that need you.** A stalled sprint, a blocked story and a
  written release verdict (yes, NO or UNVERIFIED) raise a toast; the first scan after start only
  sets the baseline and announces nothing.
- **Session monitoring, inherited from claude-control.** Every Claude Code session on Windows and
  in WSL with its state, its context use and a one-click jump to its window - the monitor this app
  was forked from, unchanged in what it does.
- **Opt-in self-update from this repository's releases.** Off until you switch it on in Settings.
  It checks once a day for a newer `scrum-control-v<version>` release (the plugins' releases in the
  same repository are ignored), verifies the download against the release's `SHA256SUMS.txt` before
  anything is written, stages it, and swaps it in on the next start. Nothing is requested while the
  setting is off.
- **Runs side by side with claude-control.** Its own name, data folder, notification scheme and
  shortcut (`Ctrl+Alt+S`), so neither app disturbs the other.


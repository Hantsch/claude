# Implementation notes

How [CONCEPT.md](CONCEPT.md) maps onto the code, and the decisions taken where the concept
left a choice open. Written after building v1 (2026-08-05); the concept itself is unchanged
and remains the reference.

---

## 1. Where each part of the concept lives

| Concept | Code |
|---|---|
| §3 core / no Electron imports | `src/core/**` — enforced by `test/unit/boundaries.test.ts`, which scans every file under `src/core` for an Electron import (typecheck does *not* enforce this: `tsconfig.node.json` covers `core/` and `main/` in one project) |
| §3 `ClaudeAdapter` boundary | `src/core/adapters/claude/{adapter,paths,records,jsonl,tail,summarize,ide}.ts` |
| §4 registry as authoritative liveness | `src/core/registry/registry.ts`, `src/core/registry/liveness.ts` |
| §4 `ide/*.lock` privacy constraint | `src/core/adapters/claude/ide.ts` — `parseIdeLock` picks three fields by name; `authToken` is never read into a variable |
| §5.1 three tiers | live: `ClaudeAdapter.readStatus`; history index: `ClaudeAdapter.indexHistory`; detail: `ClaudeAdapter.readDetail` |
| §5.2 tail reading, window doubling | `src/core/adapters/claude/tail.ts` |
| §5.2 torn write / bookkeeping tail | `src/core/adapters/claude/jsonl.ts`, `records.ts` (`SEMANTIC_TYPES` allow-list) |
| §5.3 250 ms debounce, 5 s tick | `src/core/watch/watcher.ts`, `ControlEngine.startTick` |
| §5.4 repository seam | `src/core/store/sessionStore.ts` (`SessionRepository` + `InMemorySessionStore`) |
| §6.1/§6.2 state machine | `src/core/state/machine.ts` |
| §6.3 per-tool thresholds | `src/core/model/settings.ts` (`DEFAULT_THRESHOLDS.perToolWorkMs`) |
| §6.4 context pressure + auto-widening | `src/core/state/contextPressure.ts` |
| §6.5 tray aggregation | `src/core/state/aggregate.ts`, `src/main/tray.ts` |
| §6.6 notification discipline | `src/core/state/notifications.ts` (pure decision), `src/main/notifier.ts` (rendering) |
| §7 jump to session | `src/main/focus/{focuser,win32,processChain}.ts` |
| §8 tray popover | `src/renderer/popover.tsx`, `src/main/windows.ts` |
| §8 main window | `src/renderer/App.tsx` + `components/**` |
| §9 adapter interface | `src/core/adapters/types.ts` |
| §10 fixtures and tests | `test/fixtures/samples/**` (committed files, see `test/fixtures/README.md`), `test/fixtures/builders.ts`, `test/unit/**` |
| §11 M1 CLI | `src/cli/index.ts` |
| N3 portable EXE | `electron-builder.yml`, `npm run package` |

---

## 2. Decisions taken where the concept left a choice

### Single-instance lock — added (§12 said "Recommendation: add it in M2, awaiting your call")

`app.requestSingleInstanceLock()` in `src/main/index.ts`. A second launch focuses the
existing window instead of starting a second observer. Without it every toast would fire
twice, which defeats the purpose of the app. **Revert by deleting the guard** if you want two
instances.

### `queue-operation: "remove"` — a third operation the research did not name

§6.2 says "enqueue seen with no matching dequeue → queued". A census over all 290 real
transcripts found a third value: `enqueue` 997, `dequeue` 775, **`remove` 218** — a queued
prompt the user withdrew. Counting only enqueue/dequeue left real sessions pinned to
`queued` permanently, and `queued` is deliberately invisible to the tray colour, the badge
and the toasts, so a finished session would never announce itself.

`hasPendingQueueEntry` therefore reduces to a single question: **is the newest
`queue-operation` in the tail window an `enqueue`?** Anything else — `dequeue`, `remove`, or
a value this version has never seen — clears. A false `queued` silences the app; a missed one
costs a single toast, so the rule is deliberately biased towards "not queued".

The known cost: `enqueue A, enqueue B, dequeue A` reports "not queued" although B is still
pending. At that moment A has just started, so the session derives as `working` and `queued`
would have been suppressed anyway. Regression fixtures:
`test/fixtures/samples/.../queue-remove.jsonl` and five rows in `test/unit/machine.test.ts`,
including the `enqueue, enqueue, remove` shape that a counting-only rule gets wrong.

### Status derivation details the concept did not spell out

- **Parallel tool calls in one assistant record.** §6.2 assumes one pending call. When a
  record issues several (`Read` + `Bash` together), the machine uses the *most permissive*
  per-tool threshold of the unpaired set, so a fast tool running next to a slow one cannot
  produce a false overdue verdict — and the tool that set that threshold also decides the
  speed class, since it is the call the session is really blocked on.
- **A partially answered turn.** If the newest semantic record is a tool result but an
  earlier call of the same record is still unanswered, the session stays `working` — that is
  the literal §6.2 rule (`R.type == user → working`). Those calls are kept as
  `stalledTools` and drive the "current tool" display, but never escalate to an overdue
  state.
- **`queued` priority.** §6.2 lists `queued` without an ordering. It is applied after the
  base state and only when the session is not `working`/`waiting`/`stale`, so an enqueued
  prompt never masks a turn that is actually running — and an overdue turn is still a
  running one.
- **Nothing decays with age.** The `T_idle` rule that turned every state into `idle` is gone
  (§6.1): elapsed time produces at most one transition, `working` → `waiting` or
  `working` → `stale`, and the session stays there. Whether an old session is still worth
  showing is decided by `isTrayWorthy`, not by the state machine.
- **Speed class = budget.** `isSlowTool` is `workThresholdFor(tool) > tWorkMs` rather than a
  second hard-coded list, so the two can never disagree and the Settings sliders are the
  single knob. `Agent` (20 min) and `Workflow` (45 min) are the reason a long-running
  subagent reads `working`, and `stale` rather than `waiting` when it does go over.
- **`stop_sequence`** (36 records in the sample) is treated as output, not as a handover —
  only `end_turn` means `done`.

### Tray icon rendering

The tile is drawn in code (`src/main/tray-icons.ts`), at the exact physical size Windows asks
for, in the same `--status-*` colours the sessions list and the popover use for the same state.
The tray therefore shows the app's own status dot, not a second icon vocabulary.

Four things about it are deliberate:

- **The mark fills the box.** Windows hands the tray a fixed pixel box — 16 px per 100 % of
  display scaling — and 16 px is the whole picture, not a thumbnail of one. The mark is 80 % of
  that box; `trayPixelSize` reports the physical size and the tile is rendered at it, so nothing
  is ever resampled, and the tray is rebuilt when display scaling changes.
- **Shape as well as colour.** `done` is a filled disc, `waiting` the same disc with a notch
  bitten out of it and its halo around it (the halo `.dot.halo` draws in the window), `working` a
  disc with a white core, `none` and `stale` hollow rings — small and thin for `none`, full size
  for `stale` — and `mixed` a `working` ring around a `done` core. Amber against green is the
  pair colour vision drops first, and it is the pair the badge counts, so it does not rest on hue
  alone. `test/unit/trayTileContrast.test.ts` measures both channels on the rendered pixels.
- **Two palettes, one geometry.** `LIGHT_STATE_COLORS` mirrors `STATE_COLORS` in the light
  scheme's `--status-*` hues, dark enough to read on a light taskbar; `icon-assets.ts` picks
  between them off `nativeTheme.shouldUseDarkColors` and rebuilds on a live theme switch
  (`tray.ts`'s `retheme()`). The picture is identical either way — only the ink changes.
- **The badge is drawn onto the same bitmap** (a 3×5 pixel font composited onto Electron's
  premultiplied BGRA). It is a function of a live count, so it could never have been shipped art
  either.

The tile used to be shipped art instead: `scripts/build-icons.py` cut a generated rounded
near-black plate with a glowing ring into one PNG per state per tray size, plus a second set
inverted and re-hued for a light taskbar — 72 files. At the size the tray actually shows, the
plate ate the box and the state went with it. `npm run icons` still exists, but only for the
window icon (`app.ico`, `app.png`) and the toast logo per notifying status (`app-waiting.png`,
`app-done.png`) — art at 256 px, where art works.

### Window focus: one VS Code process, many windows

Measured while building: one VS Code process (`pid` in every `ide/*.lock`) owns **one window
per open workspace**. §7 says "focus that lock's `pid`", which is ambiguous with three
windows under one pid. `findWindowForPid` therefore takes the matched workspace folder's name
as a title hint and picks the window whose title contains it. Verified against three
concurrently open workspaces.

`koffi` is loaded lazily inside a `try`/`catch`; if it cannot load, focus falls back to
`WScript.Shell.AppActivate` via PowerShell, and the Settings → Diagnostics pane names the
backend in use. When Windows refuses foreground activation, `FlashWindowEx` flashes the
taskbar button and the UI says so rather than claiming success.

### Session labels

`aiTitle` is used as the label when present (§8). The fallback is the newest prompt, but raw
prompts contain machinery the user never typed — slash-command wrappers
(`<command-name>/goal</command-name>`), system reminders, IDE selection blocks, and Claude
Code's fixed "Caveat: …" preamble for local-command output. `cleanPromptText` strips those.

### History table wording

`finalStatus` is the state a transcript ended in, evaluated at the moment of its last record.
`working` for a session that is over means "cut off mid-turn", so the history table says
exactly that (`HISTORY_FINAL_LABEL` in `src/shared/presentation.ts`). The underlying status
vocabulary is unchanged.

### Four deviations from the §9 adapter interface

Two added methods:

- `readHistoryEntry(path)` — indexing one transcript, used when a session ends so it appears
  in history without re-walking the tree.
- `listIdeWindows()` — the window mapping is agent-specific data (`~/.claude/ide/*.lock`), so
  it belongs behind the adapter rather than in `main/`.

Two changed signatures:

- `watchRoots(): WatchRoot[]` instead of `string[]` — the watcher needs the kind of each root
  (registry / transcripts / ide) to route the event, and a depth, because
  `projects/<slug>/<id>.jsonl` is one level deeper than the other two roots.
- `readDetail(id, transcriptPath?)` — the caller usually already knows the path from the live
  session or the history entry, and passing it avoids re-scanning every project directory.

### Efficiency detail not in the concept

On every 5 s tick the engine `stat`s each live transcript and re-reads it only when size or
mtime changed; otherwise it re-derives the status from the cached facts. Elapsed-time
transitions (`working` → `waiting`, `working` → `stale`) therefore cost no file reads, which
is what keeps an all-day tray app close to idle.

### Debounce ceiling

§5.3 specifies a 250 ms trailing debounce. A pure trailing debounce can be starved: appends
arriving less than 250 ms apart keep resetting the timer, so a long active turn could delay
detection past N4's 2 s. `FileWatcher` therefore also carries a max-wait (default 1 s) — the
buffer flushes at the debounce *or* one second after the first pending event, whichever comes
first. Covered by the burst test in `test/unit/pipeline.test.ts`.

---

## 3. Requirements coverage

| # | Where |
|---|---|
| F1 live list | `ControlEngine.getSnapshot` (Sessions view) and `traySessions` (popover, tray menu) |
| F2 working / waiting / done | `core/state/machine.ts`; the two overdue cases split into `waiting` ("needs you?") and `stale` (§6.3) |
| F3 tray icon = most urgent | `trayStateFor`; `trayIconFor` adds the `done` + `working` tile; art loaded by `icon-assets.ts` |
| F4 overlay badge | `paintBadge` onto the tile in `icon-assets.ts`; empty at zero |
| F5 toast on done/waiting | `Notifier` + `NotificationGate` |
| F6 click focuses the window | `WindowFocuser`; toast click, popover row click, row double-click, detail button |
| F7 history | `indexHistory` + `InMemorySessionStore.listHistory` + History view |
| F8 project filter | `HistoryQuery.projectKey`, plus a project filter on the live list |
| F9 context pressure | `ContextWindowEstimator`, `ContextGauge` |
| F10 group by project / branch | `groupSessions`, Sessions view |
| F11 subagent tree | `buildSubagentTree`, `SubagentTree` |
| N1 local only | no network code; renderer CSP `default-src 'none'`; no `publish` target |
| N2 read-only | files opened `'r'` only; asserted by the fingerprint test in `test/unit/pipeline.test.ts` |
| N3 portable EXE | `electron-builder.yml` (`portable`, `requestExecutionLevel: user`), no autostart |
| N4 < ~2 s latency | 250 ms debounce + tail read; asserted by the latency test |
| N5 < ~2 s cold start | live tier only (~6 × 64 KB); asserted against a ~250 MB tree; measured 285 ms against the real `~/.claude` |
| N6 English | code, comments, UI |
| N7 explicit adapter boundary | `core/adapters/types.ts`, one implementation, no plugin loader |

---

## 4. Known limitations carried forward

- `waiting` remains a heuristic (§6.3), now narrowed to overdue *fast* tools so the slow-tool
  false positives land in the silent `stale` state instead. Hooks are still the designated
  upgrade path to an exact signal.
- Subagent *inner* timelines are still unavailable (`isSidechain` false everywhere), so
  `SubagentNode.children` exists but stays empty.
- The context window is still an estimate; auto-widening only ever widens.
- History lives and dies with `~/.claude/projects/` (§5.4); the repository seam is where
  SQLite would go.
- The project-slug rule is derived from observation (`[\\/:.]` → `-`). If it is ever wrong,
  transcript resolution falls back to scanning project directories for the session id, so a
  wrong slug degrades performance, not correctness.

---

## 5. WSL hosts

How CONCEPT §2 is built. One `ClaudeAdapter` per *root*, composed by `MultiRootAdapter`; the
engine still sees a single `AgentAdapter`.

| Part | Code |
|---|---|
| Root discovery (`wsl.exe -l --running -q`, UTF-16LE decode, `docker-desktop*` skipped, `/home/*/.claude` + `/root/.claude` with `sessions/` or `projects/`) | `src/core/hosts/roots.ts` — `discoverRoots` (fresh), `createRootDiscovery` (cached 60 s) |
| Path mapping | `src/core/hosts/paths.ts` — `toWindowsPath`, `toLinuxPath` |
| Liveness of a Linux pid | `src/core/hosts/wslProbe.ts` — `WslProcessProbe`, `parseProcStatStartTime` |
| Composition, routing, merge | `src/core/adapters/multiRoot.ts` |
| Wiring | `src/core/createEngine.ts` (`hostRoots()`), `wsl.enabled` in `src/core/model/settings.ts` |
| Jump to a WSL session | `src/main/focus/focuser.ts` (`focusWslSession`), `pickCodeWindow` in `win32.ts` |

Decisions:

- **Canonical Windows form of a non-drive Linux path** is `\wsl.localhost\<distro>\<path>` with
  backslashes. `normalizePathKey` folds separators, so the forward-slash form Node reads and the
  legacy `\wsl$\<distro>` host name (now also folded) share one project key.
- **The raw registry `cwd` stays on `LiveSessionRef` and `SessionView`** (it is what the slug and
  the transcript lookup need, and what "copy path" should offer a WSL terminal). The mapped path
  is `ProjectRef.path`; `ProjectRef.key` and `groupKey` derive from it.
- **`pid` of a WSL session is a Linux pid.** Everything that asks the Windows process table
  skips it: `ClaudeAdapter.readStatus` uses the distro probe, the engine's orphan rule and
  `WindowProbe.candidatePids` ignore non-Windows hosts, and the focuser never walks a chain.
- **`procStart` is compared for equality in WSL** (`ProcessProbe.stampMatches`). The Windows
  comparison tolerates one second of FILETIME ticks; applied to clock ticks since boot it would
  accept every pid.
- **A discovery failure never removes the Windows root**, and `wsl.enabled: false` skips
  `wsl.exe` altogether. Toggling the setting at run time re-discovers on the next refresh.
- **Watching.** chokidar covers the Windows root only (`MultiRootAdapter.watchRoots`). A WSL
  transcript change is found by the 5 s tick, which `stat`s every live transcript.
- **IDE locks** are read from Windows roots only: a lock in a WSL root names a Linux pid.
- **Known gap.** A distro that stops between two discoveries (up to 60 s) is still read through
  its share, which starts it again. `wsl.exe` is deliberately not run per tick to close that.

---

## 6. Scrum state

`src/core/scrum/` is the pure core behind CONCEPT §4 and the decision logic of §8. No Electron, no
writes; chokidar is the only dependency, as in `core/watch`.

| File | Job |
| --- | --- |
| `parser.ts` | The single door to the scrum-cockpit mod's `hooks/scan.ts` (relative import, bundled with the app); re-exports the functions and types the rest of `core/scrum` uses. |
| `reader.ts` | `createFsReader(configDir)`: scan.ts's `Reader` on `fs/promises`. Missing file is `null`, missing directory is `[]`; other errors throw. Listings of 64 entries or fewer carry `mtimeMs` (the trail's heartbeat); a requirements folder with hundreds of stories skips the `stat` calls. |
| `types.ts` | `ProjectScrumSummary` and the notification types and defaults. Self-contained so the renderer can import it (it is in `tsconfig.web.json`). |
| `summarize.ts` | `summarize(snapshot, { now, hasWorkingSession })`, pure. Band line, stall rule (trail silent 15 minutes or more, sprint in progress, no working session), time left at the average. |
| `events.ts` | `scrumEvents(prev, next)`, `filterByToggles`, `DEFAULT_SCRUM_NOTIFICATIONS`. |
| `monitor.ts` | `ScrumMonitor`: per-project refresh policy (add, debounced watch, 15 s or 60 s poll). Clock, timers, reader, watcher factory and scanner are injectable. |

Decisions:

- **Compiling the cross-folder import.** `tsconfig.node.json` lists `plugins/scrum-cockpit/hooks/scan.ts`
  and `types/index.d.ts`, plus `src/types/claude-code.d.ts`, an ambient stand-in for the engine's
  `Shaped<T>` that `types/index.d.ts` names. The plugin is not edited. The plugin's own `tsconfig.json`
  extends a file the engine writes (`.claude-plugin/types/tsconfig.json`, absent in a clean checkout), and
  esbuild looks up the nearest tsconfig of every file it transforms, so `vitest.config.ts` and the main and
  preload sections of `electron.vite.config.ts` pass `esbuild.tsconfigRaw` as a string, which turns that
  lookup off.
- **What counts as "the sprint".** `sprint` is the one with `status: in-progress`; a planned one is
  `nextPlanned`, a finished one in phase 4 is `releasing` (the band line shows it as
  `S09 Release 2/2 · Release check`).
- **Errors keep the last read.** A scan that throws sets `error` on the previous summary instead of blanking
  the project; a project whose first scan fails has an empty summary with `error`. `scrumEvents` skips any
  summary with an error.
- **Story durations over 12 hours are ignored** for the average and the time left: scan.ts measures
  `build · started` to `story · done` with a clock that may or may not carry the date, and a trail that mixes
  `08:30:50` with `2026-11-17 08:36` otherwise yields differences of years.
- **Watch scope.** `.claude/` and the profile's `sprints-path` (re-read after each scan), depth 3, local
  drive-letter paths only; Claude Code's own `worktrees`, `projects`, `plugins` and `todos` folders under
  `.claude/` are ignored. `.git/ai-scrum/` is not watched (the spec names two roots); a release check that
  starts is found by the next poll, within 60 seconds, then polled every 15.
- **Notification dedupe keys** are `projectKey|kind|sprintId|storyId|discriminator`. The discriminator is
  empty except for `stalled` (the trail's mtime, so a second stall after the trail moved on is a new event)
  and `releaseVerdict` (verdict kind and the check's end time).

---

## 7. Projects and tray

How CONCEPT §3, §5 and §8 are wired. `src/core/projects/` is pure apart from the service's use of the
engine, the monitor and a liveness probe, all injected; the only Electron-side pieces are the window
lister and the focuser.

| File | Job |
| --- | --- |
| `core/projects/titles.ts` | `titleMatches` (segment, substring, title) and `folderBaseName`; `main/focus/win32.ts` uses the same function, so focusing and detection agree. |
| `core/projects/openWindows.ts` | `findOpenFolders`: IDE locks (pid alive, title cross-check) and the title fallback for known project paths. Output `OpenFolder { path, key, pid, via }`. |
| `core/projects/projects.ts` | `groupIntoProjects` (session to open folder, longest match) and `buildProjects` (sections, attention, order) to `ProjectView[]`. |
| `core/projects/trayState.ts` | `trayStateFromProjects` to `{ tile, badge, tooltip }`, `TRAY_TILE_ICON`, `fitTooltip` (127 characters). |
| `core/projects/types.ts` | `ProjectView`, `TrayProjectsState`; renderer-importable. |
| `core/projects/service.ts` | `ProjectsService`: recomputes on every engine refresh, monitor change and settings change; drives `ScrumMonitor`; emits `projects` and `scrumNotifications`. |
| `main/focus/windowList.ts` | The 2 s cached, never-throwing list of top-level windows with their executable names (`processImageName` in `win32.ts`, koffi `QueryFullProcessImageNameW`). |
| `main/focus/focuser.ts` | `focusProject({ path, windowPid })`. |
| `main/tray.ts`, `main/notifier.ts`, `main/toast-protocol.ts` | Tile, badge and tooltip from the projects; scrum toasts; `scrum-control://project/<encoded key>`. |

Renderer API (`window.claudeControl`, see `shared/ipc.ts`): `getProjects()`, `onProjectsChanged(cb)`,
`focusProject(key)`, `openProjectFolder(key)`, `getHostRoots()`.

Decisions:

- **Which windows count.** A lock counts when its pid is alive and the pid owns a visible window titled
  after one of its folders (whole title segment, so `claude` never matches `claude-control`). When the
  pid owns no window at all (an extension host rather than the main process) every VS Code window is
  checked instead. The fallback matches known project paths only - live sessions, the history index and
  the folders VS Code itself records (`core/projects/vscodeFolders.ts`: `storage.json`'s `windowsState`
  and every `workspaceStorage/*/workspace.json`, read by mtime). A folder name that two known paths share
  is used only when exactly one of them is in VS Code's opened-window list; paths inside an already open
  folder are skipped, and one window never goes to two folders. WSL-remote windows have no Windows-side lock, so they are found by
  title.
- **No window list, no cross-check.** Where windows cannot be enumerated (the CLI, or koffi failing to
  load) every live lock counts and the title fallback is off. `npm run cli` therefore shows fewer open
  windows than the app.
- **Every open window is a project.** A folder with ai-scrum lands under Scrum, any other under Other -
  with or without a session. Nothing can be hidden.
- **A project not scanned yet is not shown.** Whether it has scrum decides its section, so it waits for
  the monitor's first summary instead of appearing under Other for a moment. A failed scan still yields a
  summary (with `error`), so nothing waits forever.
- **Attention** is a stalled sprint plus sessions `waiting` that have not been seen (a blocked story and
  the release flags stay in the summary and drive their toasts, but raise nothing); `done` and
  `stale` do not count. A project counts once however many sessions wait. `ProjectView.sessions` holds the
  engine's visible sessions (not only the tray-worthy ones), most urgent first.
- **A sprint counts as running** while it is in progress and while its release check still runs (phase 4).
- **The tooltip** adds a last line `N projects need you` while the badge is above zero, and shortens by
  dropping whole lines (`+N more`) before it cuts one.
- **Toasts.** The first computation is the baseline; a project that shows up later, or comes back from
  announces nothing for its first summary. Each `dedupeKey` is announced once per run, and only events
  whose toggle is on are marked announced.
- **Settings.** `scrumNotifications` merges kind by kind over the defaults. A `projects` key in an older
  settings file is dropped.

## 8. Inbox

How CONCEPT §11 is built.

| Part | Code |
|---|---|
| The card format: reading, and the text of an answer | `plugins/scrum-cockpit/hooks/scan.ts` - `parseCard`, `parseAnswer`, `cardAnswerLines`, `withCardAnswer`, `withoutCardAnswer`; reached through `src/core/scrum/parser.ts` |
| Cards in the summary | `ScrumCard` in `src/core/scrum/types.ts` (the parser's `Card`, repeated for the renderer), copied in `summarize` |
| Watching the cards folder | `ScrumMonitor.profilePaths` / `watchTargetsFor` in `src/core/scrum/monitor.ts` |
| The card write into a project | `src/main/cards.ts` - `answerCard`, `reopenCard`; `toReply` checks what the window sent |
| The other write into a project: a new intake file | `src/main/intake.ts` - `writeIntakeIdea`, and `setIntakeColumn` for the `column:` line of a file the app wrote; the idea's check is `core/bridge/ideas.ts`, the call is `main/bridge.ts` |
| Evidence | `readEvidenceImage`, `evidenceFile` in `src/main/cards.ts` |
| Later | `src/main/inboxStore.ts` (`inbox.json` in the data dir) |
| IPC | `answerCard`, `reopenCard`, `discussCard`, `getInboxLater`, `setCardLater`, `getCardEvidence`, `openCardEvidence` in `src/shared/ipc.ts`, handled in `src/main/ipc.ts` |
| Lists, order, filters, keys | `src/renderer/lib/inboxModel.ts` (pure) |
| The tab | `src/renderer/components/InboxView.tsx`, `src/renderer/inbox.css`; counts in the tab bar in `App.tsx` |

Decisions:

- **N2 after the inbox.** "Read-only" was absolute; it now has exceptions (the card answer, later the intake file), pinned in
  `test/unit/boundaries.test.ts`: the files outside `core/` that write to disk are listed by
  name, `main/cards.ts` is the only one that writes into a project, and it holds exactly one
  `writeFile`. `core/` still opens no file for writing, and Claude Code's data is still never
  written (the fingerprint test in `pipeline.test.ts`).
- **A plain write, not temp file plus rename.** A card is a few hundred bytes, and a temp file
  next to it would be a stray file in the user's repository if the app died in between.
- **Stale cards.** After every answer or undo, also a refused one, the project is re-read at
  once (`ProjectsService.refreshProject`), so the window does not wait for the watcher.
- **The cards ride with the projects.** The inbox has no channel of its own: `ProjectView.scrum`
  carries the cards, the window derives the lists. The popover receives them too and ignores them.
- **The preview repeats `cardAnswerLines`.** The renderer cannot import the parser, so
  `replyLines` in `inboxModel.ts` builds the same lines; a test holds the two equal.
- **The window opens on Projects**, as before. The Inbox tab is first in the bar, and its counts
  are visible from every tab.

## 9. Story page, design prototypes, storage and cleanup

How CONCEPT §6 (story page), §13 and §14 are built.

| Part | Code |
|---|---|
| A story's parts, the finished stories, the links to prototypes, the footprint | `plugins/scrum-cockpit/hooks/scan.ts` - `parseStoryDetail`, `scanDoneStories`, `scanStory`, `storyPrototypeRefs`, `scanPrototypes`, `scanFootprint` |
| The parser's shapes turned into plain ones for IPC | `src/core/repository/story.ts`, `types.ts`; read in `RepositoryService.story` / `cleanupRead` (`service.ts`) |
| The story page | `src/renderer/components/repo/StoryPage.tsx`, `StoryBlocks.tsx`, `src/renderer/lib/storyModel.ts`, `src/renderer/story.css` |
| Serving prototype pages | `src/core/prototypes/server.ts` (token per folder, static types, the content policy), `src/main/prototypes.ts` (the `scrum-proto` scheme, the frame's confinement) |
| A link out of a prototype | `src/core/prototypes/frames.ts` (which frame was where), `prototypeRefused` to the window, `PrototypeCard.tsx` restores the page and shows the note |
| The viewer | `src/renderer/components/repo/PrototypeCard.tsx` - the one `<iframe>` of the renderer |
| Storage figures | `storageSummary` in `src/core/repository/story.ts`; `StorageSection.tsx`; the tile's total in `ProjectTile.tsx` |
| What a cleanup selects | `src/core/repository/cleanupSelect.ts` (no imports: main decides with it, the dialog previews with it) |
| The removal | `src/main/cleanup.ts` - `cleanupPlan`, `removeHistory`; `shell.trashItem` only; what blocks it in `cleanupBlocker` (`story.ts`) and `binBlocker` |
| IPC | `getStory`, `getDoneStories`, `openStoryFile`, `openPrototype`, `getCleanupPlan`, `cleanUpProject`, `prototypeRefused` in `src/shared/ipc.ts` |

Decisions:

- **N2 after the cleanup.** A second exception to "read-only", pinned beside the first in
  `test/unit/boundaries.test.ts`: `main/cleanup.ts` is the only file that names `trashItem`, has
  one call site, holds no filesystem write verb, and checks the blocker before it selects.
- **The newest finished sprint stays whole.** Found while reading the commands: `/roadmap check`
  reads the most recent review under `sprints/done/`. The footprint leaves that sprint out.
- **Unreleased stories are the owner's call.** `/release-check` reads the change type of every
  story finished since the last release tag. The app cannot know what the next release will
  hold, so the dialog says it, and the release check names stories it could not read.
- **The content policy blocks before Electron asks.** A link out of a prototype is refused by
  the page's policy before `will-frame-navigate` fires, and the frame goes blank. Main therefore
  tracks where each frame was (`did-frame-navigate`) and tells the window on a failed load
  (`did-fail-provisional-load`), which puts the last page back.
- **A scheme, not `file:`.** A prototype under `file:` could read any file the user can. Under
  `scrum-proto://<token>/` it has an origin of its own and reaches its folder only.

## 10. macOS

How the macOS parts of CONCEPT §1, §2, §5 and §9 are built. None of it has run on a Mac from
this repository's development machine; what proves it is named per row.

| Part | Code | Proven by |
|---|---|---|
| Window with the system's buttons, Dock badge and bounce | `WindowManager` (`platform`, `DockLike`) in `src/main/windows.ts`; `.app.mac` in `shell.css`; `renderer/lib/platform.ts` | `mainWindow.test.ts`, `projectsTabWiring.test.ts` (fakes) |
| Login item | `applyAutostart`, `startedAtLogin` in `src/main/autostart.ts` | - |
| Jump | `MacFocuser` in `src/main/focus/mac.ts` behind `Focuser` | `macFocus.test.ts` (a process table as text, a recorded `open`) |
| Open in VS Code | the `darwin` branch of `launchVsCode` in `src/main/vscode.ts` | `vscode.test.ts` |
| VS Code's open folders | the POSIX branch of `folderUriToPath` in `src/core/projects/vscodeFolders.ts` | `vscodeFolders.test.ts` |
| Update: find, download | `macBackend`, `replaceSquirrelStep` in `src/main/updater.ts` | `macUpdater.test.ts` (fakes; the library's step read from its installed files) |
| Update: decisions | `src/core/updates/macInstall.ts` - where the bundle is, why it cannot be replaced, what came out of the zip, the swap plan, `SWAP_SCRIPT` | `macInstall.test.ts`; the script runs for real in the validate workflow's macOS job |
| Update: unpack, swap | `src/main/macInstall.ts` - `ditto`, the detached `/bin/sh` | `boundaries.test.ts` (what it may start) |
| Build | `mac` / `dmg` in `electron-builder.yml`, `npm run package:mac`, `assets/mac/icon.png` | the `package-mac` job of `scrum-control-validate.yml` |
| Release | `scripts/ci-release-mac.ps1`, the `release-mac` job | `ciRelease.test.ts` (order and wiring, by source); the first release |

Decisions:

- **An install of its own.** Squirrel.Mac wants the update signed like the running app with a
  Developer ID. Without an Apple account the app is signed ad hoc, so the library's install
  step is replaced by the app's: verified zip, `ditto`, a check of what came out, a swap after
  quit that puts the old app back on failure.
- **No listening socket, on a Mac either.** The library would serve the zip to Squirrel from a
  loopback server. Replacing that step keeps N1 whole.
- **The swap is a shell script, and that is the argued exception.** An app cannot replace its
  bundle while it runs, so something has to outlive it. The script is a constant, every path
  is an argument checked before, and the folder it removes has to carry the app's own prefix.
- **No window enumeration.** It needs the Accessibility or Screen Recording permission. A jump
  brings the hosting app forward with `open` and says what it could not do.
- **A draft first.** The Windows job creates the release as a draft, the macOS job publishes
  it, so the latest release never lacks one platform's update file.

# Changelog — tech-rules

All notable changes to this plugin. Versions follow [semver](https://semver.org/):
**major** = a project has to change something after updating, **minor** = new capability,
**patch** = wording/fix only.

Write every change under `## Unreleased` while you work. On merge to `main` the release
workflow promotes that section to the new version number — and refuses to release while it
is empty, so no version ever ships without notes.

## Unreleased

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

## 2.9.0 — 2026-12-09

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- **`/solution-architect` evaluates the sprints since its last review.** In an ai-scrum project
  it reads every sprint finished since then — stories done and blocked, the sprint gate's
  minutes and results, the release verdict, the findings that left the review — gives each a
  verdict (`clean`, `costly`, `leaky`, `stuck`) and names what repeats across them. Each
  repetition ends in a story, a line of the profile diff, a specialist, or `watch`. The review's
  frontmatter gets `last-sprint`, where the next review starts.
- **A slow sprint gate goes to the test engineer.** A gate over its `gate-budget` (ai-scrum
  records it per sprint) is a finding of its own next to an unhealthy one: the architect briefs
  a `test-review` subagent to say what the gate's tests cost to start, which core flows prove a
  core journey and which merely pass through one, and the smallest change that brings the gate
  inside the budget. The answer becomes a narrower `e2e-core`, a story, or — last — a higher
  budget. `test-review` has the matching short form.
- **`/solution-architect auto` runs without you.** It asks nothing: a direction decision is
  taken by recommendation and listed under **Assumed**, or left open when it is not one to take
  alone (a step down in stage, a core journey dropped, a first release). As a subagent without
  the `Agent` tool it does the tech leads' and the test engineer's part itself. ai-scrum's
  `/sprint` starts it this way at a sprint's end when its roadmap check newly asks for a review.
- **The gate set knows `e2e-core` and `gate-budget`.** The architect names the command that runs
  exactly the core-journey flows; the profile diff carries both keys.

## 2.8.0 — 2026-11-19

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- New skill `electron-release` in the group `electron`: an Electron app's release, package or
  deploy workflow is built from a release job that already works, not designed fresh. Rule 1 is
  the reference (this repository, a sibling project, the skill's skeleton), copied, with every
  difference written down. Rule 2: every job starts with the checkout and the setup action, and no
  step runs project code before it. Rule 3: publishing has one owner (`--publish never` on every
  electron-builder call, the token on the publishing step only). A trap table of what was green
  locally and red on the runner in four apps: a script above the job's install, implicit
  publishing under CI, the lazily downloaded Electron binary, a test that asks the desktop for an
  icon, an artifact name with a space, a version derived twice, the release commit that never
  reaches the work branch, the 8.3 temp path, a push from a detached checkout, two release lanes
  in one repository. From a first release that took five merges: three of its four causes were
  already solved in sibling projects nobody had opened.
- New one-time file `setup-node-electron.yml`, offered by `setup` to an Electron project in which
  no composite action installs the dependencies, written as
  `.github/actions/setup-node-electron/action.yml`: Node from the version file with the npm cache,
  `npm ci`, and the Electron binary from a version-keyed cache (`electron: 'false'` skips it;
  `directory` and `node-version-file` for an app in a subfolder). Setup prints the two lines every
  job starts with; it does not edit a workflow.
- `release-prep`: a job of the release workflow that is not on the release branch yet has never
  run on a runner and makes the verdict `NO-GO`, whatever ran green - this run reorders a job's
  commands, installs once up front and removes the tokens, so it cannot stand in for that first
  run. A step that runs project code above its job's install is `NO-GO` too, and a release workflow
  changed since it last ran is a warning. A packaging command that lacks `--publish never` is now
  a finding instead of something the run's own conditions hide. The report's release checks list
  each release job as ran before, changed or never. It still starts nothing on the CI system.
- `setup`: the `CLAUDE.md` block gets a row for `electron-release` (a release, package or deploy
  workflow, the electron-builder config, a packaged-app test).

## 2.7.0 — 2026-11-14

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- `test-gates`: **load** is a fifth cause next to time, environment and the two CI ones, from a
  project with no CI whose suite was green in the sprint gate and red in the release twenty minutes
  later on the same machine. New section "Load: green on a busy machine": margin to the timeout (a
  test over a third of it in a full run is a finding while still green), what a test costs to start
  (a server or a child process makes it an integration test), groups by cost in the runner config,
  one full run per machine at a time (a lock with a heartbeat; a release that waited reads the
  green note instead of running again), proof on the runtime that ships. Rule 2 names the runner's
  own wait defaults (`vi.waitFor`, `vi.waitUntil`, `expect.poll`, Testing Library 1 s; Playwright
  `expect` 5 s) as per-wait timeouts below the central one. The lanes say what "provably ran on the
  released commit" means without CI. `load` joins the dependency classes; the red-on-CI procedure
  also covers red in one run and green in the next. Enforcement gains the wait budget with a
  counted guard test, the lock and a margin list.
- New one-time file `vitest-waits.ts`, offered by `setup` to a project that tests with Vitest and
  has no central wait budget: a setup file that puts `vi.waitFor` and `vi.waitUntil` on 10 s. Setup
  prints the config lines and the guard test; it does not edit the Vitest config.
- `test-review`: sweeps for waits on a runner default, server- and process-starting tests,
  whether full runs are serialised and a gate history of accepted red gates; measures the slowest
  file alone against the full run and lists every test over a third of the timeout; a new report
  section "Load and margins"; the rule "causes, not casualties" - tests that fail for one reason
  are one finding with one guard. A short form (the sweeps only, one question) for the solution
  architect's test engineer.
- `solution-architect`: a "gate health" evidence step (a red gate that was accepted, test fixes
  between a sprint's end and its release, a `missed` release check, one test command run by several
  actors on one machine, runtime drift, no test review). An unhealthy gate gets a test-engineer
  subagent first, briefed with `test-review`; the first story then repairs the cause it names with
  a guard, tighter gates wait behind that story, and the report's new "Specialists" section
  (replacing "Measurements wanted") commissions `/test-review all` with its brief.

## 2.6.0 — 2026-11-13

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- New group `ui` with the skill `design-system`, installed in every project with a user-facing
  surface (a UI library or browser bundler in a `package.json`, an `index.html` in a source tree, a
  .NET UI project). It makes the design system the starting point of UI work instead of a review
  afterwards: find the project's design system before the first line of UI code, read the screen's
  archetype and its reference, write need → component down, put a missing component into the kit
  first, use values only through tokens, no browser dialogs (`alert`/`confirm`/`prompt`), text a
  user or an agent wrote through the rich-text component, and compare the rendered screen with its
  reference before calling it done. A project with a UI and no design system gets one first: a
  read-only inventory, the direction asked from the user, a design document with rule ids, a
  dev-only reference page built from the real components, a drift scan and a baseline review.

## 2.5.0 — 2026-11-03

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- `solution-architect` (group `all`, user-invoked, never model-invoked): `/solution-architect
  [<question or focus>]`, a technology-agnostic solution architect. From cheap evidence - CI and
  release workflows, releases and tags, the test inventory, the roadmap phase, churn - it decides
  the project's stage (`prototype` / `mvp` / `stable` / `live`), the core journeys, the gate set
  for that stage and whether release pipeline and tests fit together. Stack-specific questions go
  to at most three tech-lead subagents, each applying one installed stack skill; timings it leaves
  to `/common:architecture-review tests`. Writes `<architecture-path>/<date>-solution-review.md`
  (frontmatter `date`, `stage`, `stories-done`) with an ai-scrum profile diff, a proposed
  `## Test lanes` table and - with an ai-scrum profile - the catch-up stories as drafts marked
  `kind: debt`. Applies nothing: no profile, `CLAUDE.md` or code edits.
- `setup`: the `CLAUDE.md` block names `/solution-architect` next to `/test-review` and
  `/release-prep`; the report's test-lanes line names it as a source of the table.

## 2.4.0 — 2026-10-27

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- `test-gates` (group `all`, installed in every project): which test runs in which lane - PR
  (core functionality, 6 min on the CI runner), release (smoke only, and the PR lane too unless
  the release branch provably only takes PRs with a green PR lane), release prep (everything,
  locally) and perf (advisory, never blocks) - and what a test in a blocking lane may do: no
  wall-clock assertions (cost is counted instead), timeouts only as hang detectors and never
  lowered per test, clock/zone/locale and long-form temp paths from the config, hermetic, no
  retries. The lane map as a `## Test lanes` table in `CLAUDE.md` with a command per lane, one
  runtime version file read by CI, how the perf lane warns (`PERF-BUDGET` marker lines, a
  `::warning` annotation), flaky / brittle / pointless tests and the quarantine, the procedure for
  a test that is red on CI and green locally, and what a project can add to enforce it (a lint
  rule for the common shape, guard tests, a pre-push hook) - none of which setup installs.
- `test-review` (group `all`, user-invoked): `/test-review [all|staged|branch [<base>]|<path>]`,
  the test engineer - measures the PR lane's runner, sweeps the suite for wall-clock, timeout,
  clock, path, sleep and history evidence, has one agent per ~4k test lines classify every test
  (function, perf, env, brittle, wiring, duplicate) and its lane, and writes
  `<docs>/reviews/<date>-test-review.md`. Read-only.
- `release-prep` (group `all`, user-invoked): `/release-prep [<release branch>]` runs everything
  the project can run before a release - every lane, all e2e flows, other platforms, perf,
  packaging, the release dry run - in a throwaway worktree of the merge result with a clean
  install, under CI-like conditions (`CI=true`, no publish credentials, an 8.3 temp path on
  Windows, the runtime version checked), fastest first, each distinct command once, re-runs a
  failing test once alone to tell red from flaky, and writes `<docs>/releases/<date>-release-prep.md`
  with a `GO` / `GO with warnings` / `NO-GO` verdict. Changes nothing in the repository.
- `setup`: the `CLAUDE.md` block gets a `/test-gates` row and one line on `/test-review` and
  `/release-prep`; the report says whether the project has a `## Test lanes` table.
- `ui-verify`: the offscreen check waits for ten animation frames before the central wait timeout
  instead of "within two seconds", and the mixed-DPI re-placement polls the window position
  instead of sleeping ~200 ms - both in line with `test-gates`.

## 2.3.0 — 2026-10-02

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- `electron-arch`: a module owns its persisted section (`section({ key, parse, defaults })`,
  unknown keys kept, the shell file holds shell state only), slices change through a mutator
  only, and quit is awaited (`preventDefault()` once, release processes, dispose-all plus every
  store's `settle()` under a bound, a failed write retried once and then shown). "Adding a
  feature" gains _Persisted section_ and _Dispose_ steps.
- `electron-arch`: "The layering test" gives "it is checkable, so check it" a shape: one
  tree-walking test (shared purity, renderer free of `electron`/`node:`, no cross-module import
  outside a story-referenced allowlist, no `electron`/`process.env` under `modules/`), with
  `oxlint` as an optional mirror.
- New skill `electron/renderer-guidelines`: shell + modules layout, import boundaries, one
  query/mutation hook for main-owned data, mandatory desktop primitives (`NameDialog`,
  `ConfirmDialog`, `Tabs`, one `ErrorBoundary`), the rule of three across the tree, component
  size and effect limits, failure surfaces, shared test support.
- Setup installs `renderer-guidelines` for Electron projects and skips `react/frontend-guidelines`
  there (an installed copy is offered for removal); `design-tokens` stays.
- `typed-ipc` gains "The module bus is a contract too": per-module contract map,
  `defineModule`/`createModuleClient`, one `Outcome` envelope (never nested), a per-module
  coverage test, manifest-derived module ids, and the parallel "Adding a module handler"
  procedure.
- `ui-verify` says what a flow may assert, adds an expected-failure list (quarantine) for
  `flows`, tests the fixture against the app's real state loader, and keeps shared steps in
  `lib/`.
- `design-tokens` lets a mouse-and-keyboard-only desktop app record one project-wide floor
  deviation instead of one row per control; `ui-verify`'s gate reads that floor from the
  stylesheet.
- The managed CLAUDE.md block asks for one deviation row per rule deviated from, never one per
  control.

## 2.2.0 — 2026-10-01

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- **`ui-verify`: the invisible run covers every window, not just the main one.** The harness
  flags, offscreen position and throttling switch come from one shared module that every
  `BrowserWindow` uses - an overlay or secondary window that bypasses it is the one that pops up.
  Harness helpers select windows by identity instead of `getAllWindows()[0]`, and `resize()`
  corrects the content-size drift an offscreen frameless window shows on a mixed-DPI Windows
  desktop. New checklist item for both.

## 2.1.0 — 2026-09-25

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

### Changed

- **`ui-verify`: a test run stays off the desktop, not just out of the focus.** New section
  _An invisible run_: the harness window is placed left of every display at its normal size, keeps
  painting (`backgroundThrottling: false`, Windows' `CalculateNativeWinOcclusion` switched off
  before `ready`), skips maximize/fullscreen, and the harness's `resize()` no longer centres it.
  `<APP>_UI_VISIBLE=1` brings it back on screen for debugging, and a `harness-offscreen` flow
  asserts bounds, focus, visibility and frame rate. The developer keeps working during a run; the
  price is not watching it. Measured on Windows; macOS is named as unverified.
- **`ui-verify`: the e2e run is split into three parts, mapped to ai-scrum's gate keys.** `verify`
  (screenshots + axe in one visit) is `e2e`; `flow -- <name>` runs one flow and is `e2e-story`;
  `flows [name ...]` runs every flow or a named subset, each in its own process on a freshly written
  fixture, with progress lines and a pass count, and is `e2e-all` - the sprint's regression gate.
  This replaces the previous advice that `test:e2e` runs every flow as `e2e` with `e2e-all: none`.
  A project on the old shape keeps working; to adopt the new one, point `e2e` at the screen pass
  and set `e2e-story` and `e2e-all` - `e2e-story` is required in that shape, because ai-scrum's
  fallback is the full `e2e`, which then runs no flow at all.

## 2.0.1 — 2026-09-25

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

### Fixed

- **`backend-guidelines`: the module registration class is `public`, not `internal`.** It is called
  from the `*.Api` host, a different assembly, so the sample as written did not compile (CS0122).
  The same section and `composition-root`'s entry-file example no longer route `AddControllers()`
  through an `ApiBootstrap` helper, which broke the skill's own inline-framework-call and
  `<Concern><Role>` naming rules.
- **`typed-ipc`: the compile-time channel-completeness check could never fail.** `never` is
  assignable to everything, so `undefined as never` satisfied any declared type. The assertion now
  assigns to `never`, and the error names the missing channel.
- **`electron-arch`: `assertInside` rejects a target on another drive.** On Windows `path.relative`
  returns the absolute target when root and target share no prefix, so a renderer-supplied
  `D:\...` path passed containment. The check is now exact (`..`, `..<sep>...` or an absolute
  result) and no longer rejects a child literally named `..name`.
- **`json-store.ts` no longer treats an unreadable state file as absent.** A locked or
  permission-denied file made `load()` return defaults, and the next write replaced the user's
  data; `load()` now rejects on anything but `ENOENT`. One-time file: an existing copy in a project
  needs the three-line patch by hand.
- **`launch.js` no longer triggers Node's DEP0190 deprecation warning** on every `npm run dev` on
  Windows with Node 24 or later: the Windows branch passes one quoted command string to the shell
  instead of an args array. One-time file: apply the same change by hand to an existing copy.
- **`design-tokens`:** the iOS auto-zoom snippet referenced an undefined `--fs-base` token, so the
  16px floor did nothing; now `max(1rem, 16px)`.
- **`frontend-guidelines`:** the no-default-exports rule names the tool-required exceptions (CSF
  story `meta`, config files) and shows the `React.lazy` named-export shim, so it no longer
  contradicts the story and lazy-route steps in the same skill. `PageHeader` was listed as both an
  organism example and a mandatory molecule; the layer map now uses `Sidebar` as the organism
  example.
- **`csharp-unittest`:** the test template no longer uses the abbreviated local `repo`, which
  `backend-guidelines` forbids and `/dotnet-review` flags.
- **`dotnet-review`** no longer hardcodes repo-root paths to its sibling rules, which did not exist
  when the dotnet group was installed nested; and `branch` takes an optional base
  (`/dotnet-review branch dev`), because diffing against the default branch on a project that
  integrates via `dev` reported everyone's unmerged work as the branch's own violations.
- **`ui-verify`:** Shape, script list, Flows and Procedure now name the `test:e2e` run and
  `flows/<name>.mjs` that the 2.0.0 intro already required; `test:e2e` runs every flow, a story runs
  its own by name.
- **`karpathy`:** the closing section pointed at the `common` plugin, which has not shipped the
  skill since it moved into this payload; it now names `.claude/skills/karpathy/SKILL.md` and the
  managed `CLAUDE.md` block.
- **`/tech-rules:setup`:** offers the one-time files on an update too when the target is missing —
  an installed `electron-arch`/`ui-verify` skill sent users to setup for them, and setup refused on
  every run after the first. The lock's `groups` is now the default group set on an update: a
  declined group is offered again as an addition but never installed unasked, and a kept orphan
  stays recorded. A `local` file or a kept orphan is re-asked about only when the plugin version
  changed. A group with a user-invoked skill stays at the repo root (a nested `/dotnet-review` is
  not invocable until Claude has touched that subtree), and a `package.json` with `react-native` or
  `expo` is a _looks wrong_ case for the `react` group rather than a detection.
- README: the skill table says what a skill _covers_, not what it enforces; the install block names
  the marketplace step; the `local` wording matches setup.

## 2.0.0 — 2026-09-07

### Changed

- **`ui-verify` no longer sells a screenshot as acceptance.** It pointed at ai-scrum's retired
  `live-smoke-required` / `live-smoke-how` flags and answered them with `npm run shot`. A PNG
  proves that a screen renders; it cannot fail an acceptance criterion. The skill now names the
  same harness as the base for a functional Playwright suite (`npm run test:e2e` — same app start,
  same scrubbed env, same seeded fixture) and points at ai-scrum's `ui-acceptance-required` plus
  its `e2e` profile entry. Trigger list extended to functional/e2e tests driving a real Electron
  UI.

## 1.1.0 — 2026-08-20

### Changed

- **`ui-verify`** now writes down the session model it was silent about: one app session per fixture
  variant, `page.reload()` between screens, a fresh app only for a screen whose subject is the cold
  boot (`coldStart: true`) or after a crash. Two implementations of this skill read it in opposite
  ways - 56 launches and two minutes of stolen focus versus 2 launches and under 30 seconds, with
  identical evidence.
- **`ui-verify`**: a run must not take the keyboard focus. `window.show()` activates from the main
  process on `ready-to-show`, so the app has to offer `showInactive()` under the verification flag
  the harness already sets - the harness cannot fix this from outside.
- **`ui-verify`**: relaunching does not reset the fixture, it re-reads it. State resets come from
  rewriting the fixture, which is now required at the start of every run instead of only when the
  fixture is missing.
- **`ui-verify`**: screenshot and axe must come from the same visit to a screen, and console output
  must be attributed per screen rather than per session. Plus the exit-code contract (0 clean, 1
  harness or app failure, 2 accessibility findings), a flow API for scripting a story's own
  acceptance steps, a screen filter for the fast edit/verify loop, and the fixture's duty to switch
  off boot-time side effects that reach outside it (a scan of the real system, a network call).
- **`ui-verify`**: two absolutes softened into conditions - content in every shipped language only
  applies when the UI ships more than one, and the numeric a11y floor read from the stylesheet only
  when the project has such a token. A mouse-driven desktop app has no tap-target floor, and
  inventing one in the harness is a design decision the harness does not own.

## 1.0.0 — 2026-08-18

First release. The house rules stop being a plugin you have to install and become part of the
repository they apply to, so a contributor who never installed anything still gets them.

### Added

- Command **`/tech-rules:setup`** (`commands/setup.md`) — detects the stack, installs the matching
  rule groups as project skills in `.claude/skills/`, writes `.claude/tech-rules.lock` (version,
  groups, `git hash-object` per file), and maintains a marked pointer block in `CLAUDE.md` after an
  explicit yes. `check` reports without writing. An untouched copy is overwritten on update, an
  edited one is diffed and asked about, a kept one is recorded as `local`, and a group whose stack
  disappeared is only deleted after a question.
- **Rule payload** under `templates/skills/<group>/` — group `all`: `karpathy`; `dotnet`:
  `backend-guidelines`, `composition-root`, `csharp-unittest`, `dotnet-review`; `react`:
  `frontend-guidelines`, `design-tokens`; `electron`: `electron-arch`, `typed-ipc`, `ui-verify`.
  Content unchanged from the retired `react`, `dotnet` and `electron` plugins and from `common`,
  whose `karpathy` skill moved here; only the
  managed marker was added and the two references to the one-time files were rewritten, because a
  `${CLAUDE_PLUGIN_ROOT}` path does not resolve once a file lives in a project.
- **`dotnet-review`** — the former `/dotnet:review` command as a skill (`disable-model-invocation`,
  so it still only runs when invoked), reading the rules from `.claude/skills/` instead of from the
  plugin.
- **One-time files** `templates/oneshot/launch.js` and `templates/oneshot/json-store.ts` — offered
  for an Electron project when the target is missing, then user-owned forever, with no marker and
  no lock entry.
- Selective install by detected group, on purpose: skill descriptions sit in every session's
  context and are truncated when the listing overflows, which would strip the trigger sentences the
  rules are matched on.
- Setup reports the three silent failure modes: a project skill or command of the same name, a
  personal `~/.claude/skills/<name>/` copy that shadows the project one, and an old per-stack
  plugin still installed and duplicating every rule.

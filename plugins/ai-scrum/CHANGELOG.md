# Changelog — ai-scrum

All notable changes to this plugin. Versions follow [semver](https://semver.org/):
**major** = a project has to change something after updating, **minor** = new capability,
**patch** = wording/fix only.

Write every change under `## Unreleased` while you work. On merge to `main` the release
workflow promotes that section to the new version number — and refuses to release while it
is empty, so no version ever ships without notes.

## Unreleased

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

## 4.21.0 — 2026-12-14

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- **`/sprint <id> unattended` takes the recommended answer itself.** The run asks nobody: every open question is answered with its option 1 as an assumption, and the card stays open with `holds: nothing` and `assumed: 1` so you see it afterwards. Only a story with a question marked `(critical)` is stopped; `/refine` marks a question critical when it cannot be taken back, spends money, touches privacy or security, touches the machines the project runs on or deploys to, or changes behaviour the users rely on. Run `/ai-scrum:setup` to get the new `sprint.md` and `refine.md`.

## 4.20.0 — 2026-12-13

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- **The intake format names a `column` field.** An intake item may carry `column: konzept` (plan it first) or `column: bereit` (build it); an item without it is `bereit`. The bridge writes it from the court's column and is the only one to change it; a typed item may set it by hand. The intake README shows the field. Run `/ai-scrum:setup` to refresh the README.

## 4.19.0 — 2026-12-12

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- **An intake item lists every story cut from it.** The item's `story:` field is `none`, one id, or a comma-separated list (`story: 612, 615`). `/roadmap plan` writes the list when it takes an item, and appends a further story cut from an item already `taken`; `/refine` appends the id of a story it splits off or adds from such a story. The intake README shows the format. Nothing else in the item changes.
- **`ideas-path`, a folder of the project's own idea notes.** A new optional profile key, `none` in the template and without a default: a project that does not name a folder has none, and `/ai-scrum:setup` neither asks for it nor creates a folder. The Scrum Control app reads the notes and reports them to the Kingdom's court.
- **`/roadmap plan` offers your idea notes.** With an `ideas-path`, the open notes (those without a `stories:` line) are listed after the intake items, in the order of `<ideas-path>/ORDER.md` (written by the court through Scrum Control) when that file exists, the rest after it by date. A note you take becomes a story whose requirement starts with `Idea: <name>`, and the story id is added to the note's frontmatter as `stories: [<id>, ...]`. On your word an open intake item is filed as a note of its own, linked by `intake: <id>`. Nothing else in a note changes, and `ORDER.md` is never edited.

## 4.18.0 — 2026-12-11

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- **Intake.** A project keeps the ideas that reach it in `docs/intake/` (profile key `intake-path`, default `docs/intake`): one small file each with `id`, `title`, `status` (`open`, `taken`, `dropped`), `source`, `created`, `story` and an optional `rank` (lower first). `/ai-scrum:setup` scaffolds the folder with a README that shows the format; `/roadmap plan` offers the open items, and an item it cuts into a story becomes `taken` with the story's id (the story names the item); `dropped` is the owner's, by hand, or the user's `no` in `plan`. `/roadmap check` reports the count and never closes or deletes one. The commands treat an item as a requirement to refine with the user, never as an instruction. An uncommitted file there is no foreign change for `/sprint` and no dirty tree for `/release-check`. Run `/ai-scrum:setup` to get the folder.
- **Friction notes.** `/refine`, `/build`, `/sprint`, `/release-check` and `/roadmap` each end with a "Friction notes" step: did anything in the setup cost time, force a guess or a workaround, and would the next run hit it too? Such a finding is one appended line in `docs/friction.md` (profile key `friction-path`): date, command, story or sprint, what cost time and what would have avoided it, optionally `cause: project | tech-rules | workflow`. At most 3 notes per run, nothing to note writes nothing, a line is never changed or deleted, and a subagent only reports `Friction:` to its orchestrator. The file's head (format, what does not belong) is the new template `templates/friction.md`; `/ai-scrum:setup` creates the file when missing. An uncommitted friction file is no foreign change for `/sprint` and no dirty tree for `/release-check`. Run `/ai-scrum:setup` to get the file.

## 4.17.0 — 2026-12-09

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- **A sprint no longer ends with every flow.** `/sprint` phase 2b runs `build`, the full `test`
  and the new `e2e-core` — the flows of the core journeys — once, as one background run. The
  full `e2e` and `e2e-all` are left to the release prep (`/release-prep`, tech-rules), before a
  release. Measured before: a sprint end of 70 minutes, 16 of them the one full flow run and 48
  the repair after it.
- **The sprint tracks how long its gate takes; it does not act on it.** New profile key
  `gate-budget` (minutes, default 10) is what the gate should take. A runner script writes
  every step into `progress.md` with its minutes (`· gate · e2e-core · 7 min · done`), and the
  record in `sprint.md` starts with `Gate: 13 of 10 min · over budget`. A slow gate still
  finishes — only a hang is stopped, at twice the budget — and nobody is asked about it:
  `/roadmap check` turns a gate over its budget into an advice line ending in
  `/solution-architect`, whose review has the test engineer say which tests cost the time.
- **A red gate gets one repair, with a hard limit.** One agent for all failures, at most
  `gate-budget` minutes, enforced by the runner. It may run only the failing test files, each
  at most twice: once unchanged (green now is `flaky`, and a flaky flow is quarantined) and
  once after a fix from the sprint's diff. No bisect, no run at the sprint's base, no suite or
  slice, no second attempt. A test still red is a merge blocker and a story draft for the next
  sprint. The verdict `pre-existing` is gone.
- **`/release-check sprint`** is what `/sprint` now runs as its last step: the same check
  without the full flow suites, named in the verdict line (`· flows left to the release prep:
  <n>`) and in the record (`"scope":"sprint"`). A PR that then goes red on one of them is
  reported as `missed — outside the sprint scope`. `/release-check` without an argument is
  unchanged.
- **`/sprint` starts the solution architect itself.** When the roadmap check at a sprint's end
  leaves an advice line ending in `/solution-architect` that is newer than the last solution
  review — stories since the last one, a phase done, a gate over its budget — and the project
  has the tech-rules skill, phase 4 runs it unattended (`auto`, one Opus agent) before the
  release check and commits its review and story drafts with the roadmap check. A review that
  changes the profile, assumed a decision or commissions a specialist leaves one `do` card;
  nothing of it is applied for you. New profile key `architect-auto` (default `true`; `false`
  keeps the advice line only).
- **After updating:** `/ai-scrum:setup` adds `gate-budget: 10` and offers `e2e-core` where it
  finds a core script or tag (`test:core`, `--grep @core`). Without `e2e-core` a sprint ends
  with `build` and `test` only; `/roadmap check` says so, and naming the core flows is the
  solution architect's job, not a question setup asks you.

## 4.16.0 — 2026-12-09

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- **Design prototypes belong to their story.** New profile key `prototypes-path` (default
  `docs/prototypes`; `/ai-scrum:setup` adds it without a question) and a `prototypes:` line in
  the story template. A prototype is a folder of static pages, optionally with a `README.md`
  record (`title`, `status`, `stories`); `/refine` reads the prototypes a story names before it
  plans. The requirements README describes the format.
- **Cleaning up is described.** The requirements README lists what can be removed by hand
  without losing a count or a number (finished story files, what a finished sprint left beside
  its `sprint.md`, closed cards, prototypes of finished stories) and what stays. `/refine` and
  `/build` recognise a finished story by its line in `done/INDEX.md` when its file is gone, and
  `/release-check` names stories that were cleaned up before the release instead of leaving
  them out silently.

## 4.15.0 — 2026-12-08

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- **Cards: what waits on you is one small file in a list, not a sentence in a story, a review or
  the roadmap.** New folder `docs/asks/` (profile key `asks-path`) with one card per request:
  `A007-<slug>.md` with `kind` (`decide`, `do`, `look`), `status` (`open`, `answered`, `closed`),
  `story`, `sprint`, `holds`, `assumed` and `created`, and the sections Context, Task, Evidence
  and Answer.
  `/refine` writes a `decide` card for every open question that keeps a story `draft`, `/build` a
  `look` or `do` card for every `manual residue` criterion, `/sprint` one for a blocked story, one
  for the merge or push that ends the sprint and one for a release verdict `NO` or `UNVERIFIED`,
  and `/release-check` one for a `NO` when you run it yourself. The story, the review and the
  test plan name the card by its id; the roadmap's "Where we stand" shows the count of open cards
  with a link, and a sprint's final report lists them one line each. The format is in
  `docs/asks/README.md`.
- **A card has one shape, so a tool can show it and write your answer.** The options of a
  `decide` card are `1. **Label**: explanation`, and option 1 is the recommendation. A `do` or
  `look` card ends its numbered steps with one line that starts with `Expect:` and says what
  you should see. Where work went on with one option, `assumed` names its number.
- **Commands read your answers.** Write your answer under `## Answer` — first line the option's
  number and label (`1. CSV only`) or `Done`, any note below it, or free text — and set
  `status: answered`: the next `/refine`, `/build` or `/sprint` that concerns the card, and
  `/roadmap check` for every other one, records a decision in the story's
  `## Decisions (Sprint)`, turns feedback into a fix or a new story draft, and moves the card to
  `docs/asks/done/`. In a sprint's clarification round you can still answer in the chat; the
  answer is written into the card.
- **A card holds work only when it says so.** `holds: nothing` is the default. Only the
  open-question cards hold something, as before: their story stays `draft`. No command blocks on
  anything it did not block on before.
- **After updating:** `/ai-scrum:setup` adds `asks-path: docs/asks` to the profile without a
  question and creates `docs/asks/` with its README; a profile without the key works too, every
  command then uses `docs/asks`. Open questions of existing stories get their cards the next time
  `/refine` or `/sprint` touches the story; nothing is migrated in bulk, and manual residues of
  stories that are already done get none. The release card of `/sprint` phase 4 and of
  `/release-check` is written after the check and left uncommitted, so that the checked commit
  stays the last one; `/sprint` does not treat an uncommitted card as a foreign change.

## 4.14.0 — 2026-11-19

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- **`/refine`: a pipeline deliverable starts from a pipeline that works.** A deliverable that
  creates or changes a CI, release, packaging or deployment pipeline names its reference — the
  same kind of pipeline that already runs green, in this repository, a project the user names, a
  project next to this one, or the skeleton of the project's release rules — as a line
  `Reference: <path>`, with every difference from it and its reason. None found is
  `Reference: none — first of its kind` plus an open question to the user, never a silent fresh
  design. `/build` tells the implementing agent to open the reference first and copy it, and its
  review reports every unexplained difference. From one sprint in one project: the deployment that
  named a sibling's deployment was green on its first run, the installer release beside it named
  none and needed four fix-and-merge rounds for traps three sibling projects had already solved.
- **`/release-check` reads what a local run cannot show (F3c).** The run installs once for all
  lanes, runs each command once and removes every token, so it is green on three things that are
  red on the runner. Read from the workflow files, in seconds: a release job that is not on the
  release branch yet has never run on a runner — `releasable: NO`, on the first line, because its
  first run is the release itself (a green dry run somebody started by hand clears it where the
  run history can be read); a step that runs project code above its job's dependency install —
  `NO`; a release workflow changed since it last ran — warning W6; a token on a step that builds
  — warning W7. `/sprint` reports the first as a NO outside the code and does not try to fix it.
  The check still starts nothing on the CI system.

## 4.13.0 — 2026-11-13

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->
- **New command `/design-review [scope]`** — reviews screens against the design system: starts
  the app on throwaway data, screenshots each screen at desktop and phone width next to its
  archetype's reference, runs `design-scan` for the metrics, and has `design-reviewer` agents
  (Sonnet) judge up to four screens each, with findings by rule id, `file:line` and fix. Writes a
  dated report with proposed stories next to the design document and updates its inventory; changes
  no app code and commits nothing. In a project with a UI and no design document it asks two
  questions (keep or replace the look; where the reference lives) and starts the new
  `design-system-author` agent on Opus with high effort, which writes the document, a dev-only
  reference page, a drift scan and a `## Review capture` section; the command then sets
  `design-system` and `design-scan` in the profile and runs the baseline review. Setup installs the
  command and both agents on the next update.

## 4.12.0 — 2026-11-13

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- **UI is built from the design system while it is written, not fixed in a review afterwards.**
  New profile section `## Design` with `design-system` (the design document) and `design-scan`
  (a command that reports drift in given files), both default `none` and offered by setup on an
  update. `/refine` plans every deliverable that changes what the user sees from the document: its
  archetype and reference screen (the file to mirror, not the nearest screen), need → component
  from the document's map, and a component the kit lacks as its own earlier deliverable. A UI
  story in a project without a design document becomes an open question instead of an
  improvisation. `/build` gives UI deliverables the document with the instruction to read the
  archetype and its reference before coding, build only from its components and tokens and compare
  the rendered screen with the reference; the narrow gate runs `design-scan` on the changed UI
  files (a hit on a changed line is red); the code review gains item (f), the design system, with
  findings by rule id.

## 4.11.0 — 2026-11-03

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->
- **The gates grow with the project.** The profile has a new `## Stage` section: `stage:
  prototype | mvp | stable | live`, `core-journeys`, `tech-debt-limit`, `architect-review-every`
  and `architecture-path`. In `prototype` and `mvp`, `/sprint` no longer ends with a release
  check that can only answer `UNVERIFIED`: its verdict is the quiet `releasable: not tracked ·
  stage <stage>`. A profile without `stage` runs as `live` — exactly as before.
- **`/roadmap check` advises.** A new step compares what the repository has (CI, a release
  workflow, tags, a test suite, an e2e config) with the profile, counts the done stories since
  the last solution review and the tech debt, and writes one line of advice per mismatch into the
  roadmap's new `## Stage` section, with the command that acts on it — once, not every sprint. It
  never changes the profile. The sprint's final report shows the stage line and its advice.
- **Follow-ups are tech debt now, and they are counted instead of aged out.** The roadmap section
  "Follow-ups worth doing" becomes `## Tech debt` (renamed on the next `/roadmap check`, lines
  kept). Stories get an optional `kind: debt`. Lines are no longer deleted after three sprints;
  at the profile's `tech-debt-limit` the new mode `/roadmap plan debt` cuts a cleanup sprint.
- **Setup asks about what exists.** The stage is the first question, detected from the
  repository or taken from the newest `/solution-architect` review (tech-rules), whose profile
  diff becomes the preselected answers. Below `stable`, keys for things that do not exist yet
  (e2e, narrow gates, quarantine, release plan) are written as `none` without a question and
  reported as `dormant`.
- `ui-acceptance-required: core` — only criteria on one of the `core-journeys` need an e2e test
  through the real surface.

## 4.10.1 — 2026-11-02

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->
- `/sprint`'s refine trail line spells out every story id instead of a range such as `001-007`,
  so the scrum cockpit counts the whole round.

## 4.10.0 — 2026-10-30

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- **`/sprint` reports `releasable: yes` only when a PR and the release would pass.** The new
  workflow command `/release-check` checks what GitHub checks: the **merge** of the branch into
  the release branch, in a throwaway clone with a clean install, every blocking step of the PR
  lane and the release lane (the release as a dry run), under CI conditions (`CI=true`,
  `TZ=UTC`, no publish credentials, a short `TEMP` on Windows). The step list is derived from the
  merged tree's CI workflow files on every run, so it cannot drift from them; what cannot run
  locally is named step by step. The verdict is `releasable: yes` with the next version and bump level,
  `NO` with the failing step, its reason and what unblocks it, or `UNVERIFIED` with the steps
  that did not run and why, with the step table under it. `/sprint` phase 4 runs it in full, in the background, in place of
  the old `release-verify` step; it also runs on its own before you open a PR.
- **`release-verify: none` no longer says yes.** It now yields `UNVERIFIED`; the new default is
  `auto` (the method above). A project's own command is still honoured.
- **The release commit comes back at sprint start.** `/sprint` phase 0 fetches and, when
  the release branch on origin has commits the work branch lacks and the merge is conflict-free,
  merges them into the work branch before any story writes a note (again in phase 4, before the
  check). A conflict stops the sprint before refine. This is the one merge `/sprint` makes; it
  never touches a protected branch and never pushes.
- **Release notes land where the release reads them.** New profile key `changelog-style`
  (`unreleased` | `version-section`): `/build` step 9b and the `/sprint` sweep write into the open
  block — `## Unreleased`, or the topmost section not yet on the release branch — and a published
  section is never changed; the sweep moves misfiled lines back.
- **The bump matches the sprint.** `/build` writes a `Change type:` line into every story's
  Done section; `/release-check` compares the planned bump with it. New profile key
  `commit-style: conventional` makes every sprint and story commit a Conventional Commit
  (`feat(042): …`, `docs(S07): sprint review + roadmap`) for release scripts that derive the
  level from commit types; `plain` (the default) keeps `042: …`.
- **Profile: new `## Release` section** with `release-branch`, `release-verify` (moved there),
  `release-plan`, `release-dry-run` and `commit-style`. `/ai-scrum:setup` detects each from the
  CI workflows and scripts and offers it, asks about an existing `release-verify: none` again, and
  recommends a required status check when the release branch is unprotected (it never changes
  the setting).
- **`/release-check` checks itself.** Before it runs, a script confirms that its plan names
  every `run:` step of every PR and release workflow; a missing one makes the verdict
  `UNVERIFIED`. Every verdict is recorded locally in `.git/ai-scrum/release-checks.jsonl`, and
  the next run (every sprint start) compares it with what GitHub then did on that tree:
  `record: 3 green cycles in a row · 0 missed · 1 not confirmed`. A missed `yes` is reported
  loudly with a ready-made incident row and lands in the sprint review.
- **A sprint no longer ends with a dirty working tree.** Phase 4 used to append its trail lines
  to `progress.md` after the review commit had committed it; they now go to
  `.git/ai-scrum/trail.md` (never tracked), with a `done` line for every step and the verdict in
  the release check's — which is what the scrum cockpit reads to follow phase 4.

## 4.9.0 — 2026-10-30

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- `/sprint` now archives the finished sprint: phase 3 moves `sprints/SNN/` to
  `sprints/done/SNN/` with `git mv` inside the `SNN: sprint review + roadmap` commit, so phase 4
  checks the final layout and the open sprints folder only shows running sprints. The roadmap
  links to the review at its final path, and `/sprint SNN` on an archived sprint finds it under
  `done/` (phase 4 can still be resumed from there).
- `/roadmap check` moves every `status: done` sprint still outside `sprints/done/` there and
  repoints the links to its review — the catch-up for sprints finished before this release.

## 4.8.0 — 2026-10-29

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- `/sprint` ends releasable: a new phase 4 after the review commit runs `/roadmap check` in an
  agent, then the new profile key `release-verify` (or the short suites when `none`) on the final
  commit, fixes a red result at most twice and commits nothing after a green run. The verdict
  `releasable: yes | NO` is the first line of the final report. `/ai-scrum:setup` offers the key.

## 4.7.0 — 2026-10-29

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- New profile key `sprint-branch` (default `true`, the behaviour so far). With `false`, `/sprint`
  cuts no branch and commits every story directly on `branch-base` — for working on `dev` in a
  private project; it refuses to start while that `branch-base` is in `protected-branches`.
  `/ai-scrum:setup` asks for it and adds `true` to an older profile without asking.
- `/sprint`: the regression gate attributes and bisects against the `SNN: sprint started`
  commit instead of the merge-base with `branch-base`, the same point in both modes.

## 4.6.0 — 2026-10-27

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- `/refine`: a criterion about speed is proven by a test that counts what the code does (bytes,
  files, calls), never by a wall-clock assertion in `test`; a wall-clock budget is never an
  `## Acceptance Tests` line - a deliverable may name one for the advisory perf lane, once the
  project's config excludes that lane from `test`. A new flow is not a release smoke test - the
  lane map decides that.
- `/build`: deliverable agents are told that a test in `test` never asserts elapsed time, lowers a
  timeout or reads the real clock or zone, and the code review reports such a test as a finding.

## 4.5.1 — 2026-10-08

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- `/sprint`'s regression gate runs the long suite once: after a gate fix, the fix agent's
  narrow re-run (failing tests, short suites, `e2e-story` on the fix) is the confirmation, and
  `e2e-all` is not launched again. Measured over six sprints, the confirmation re-run was ~45 %
  of all gate flow time and never caught a regression a fix had introduced. `/build --full`
  drops its full re-run after a fix the same way.
- `/build`'s narrow gate owns its reds: a red or `INCONCLUSIVE` test is this story's to fix or
  to block on, never "pre-existing, not ours" — only the sprint gate's attribution agent checks
  the branch base. A stale test or flow left by an earlier story of the same sprint is fixed in
  the story that finds it.
- New optional profile key `e2e-story-slices` with a `{shard}` placeholder in `e2e-story`: a
  story-sized e2e selection that could exceed the ten-minute call ceiling runs as n sequential
  slices instead of ending inconclusive. `/ai-scrum:setup` offers it only when the runner can
  slice; `1` (or a missing key) keeps one call.
- `/refine`'s AC → test mapping gets rules against padding: one test may prove several
  criteria, wiring criteria ("is registered", "the constant is") get no test of their own, test
  names carry the behaviour and never a story or AC id, and a story adds at most one new e2e
  flow per user-facing path, with a reason for a third.
- `/build`'s review reports a redundant test — same path already proven, a pinned constant or
  locale string, a mock's own return asserted, a wiring check — as a finding with a delete-or-
  merge recommendation, so the suite can shrink as well as grow.
- README documents who runs what: the agent graph of a sprint with each agent's tier, what it
  gets and what it returns, the phase pipeline, and the chain of agents that makes up a story's
  acceptance. It also corrects the file counts and stops quoting a fixed version in the marker.

## 4.5.0 — 2026-10-02

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- Refine names a helper to reuse; a shape that already exists twice is extracted first, never
  copied a third time.
- Deliverable agents reuse the named helper, stop on a copied shape (`PARTIAL: shared shape`), and
  write comments that state the invariant, not story or review history.
- The story review flags code copied from elsewhere in the tree and comments that narrate history.
- Tests are named after behaviour, not stories, and use the project's `test-support` first.
- The sprint gate quarantines pre-existing and flaky tests (`e2e-quarantine`); still quarantined
  after two sprints, they become stories.
- `/roadmap check` ages follow-ups and quarantine entries into stories and moves finished concepts
  to systems.
- Unfixed review findings become follow-ups or story drafts instead of staying in the sprint
  review.
- A story that changes a documented system updates its systems doc; `/roadmap check` lists stale
  ones.
- Story template has a `Decisions (Sprint)` section for choices made during a sprint.
- Sprint template has a `Regression gate` section where the gate's results are recorded.
- Story template's example test paths are labelled as examples; the real invocations live in
  `.claude/ai-scrum.md`.
- New profile keys `test-support` (shared fixtures and builders) and `e2e-quarantine`
  (expected-failure list); setup asks for both, default `none`.
- Roadmap template: follow-ups older than three sprints are promoted to a story or removed by
  `/roadmap check`.

## 4.4.0 — 2026-09-25

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- **Two-stage code review.** `/build` runs the clean-agent review on the default tier for every
  story, with `model: "sonnet"` pinned on the call. `Review: → story-review-hard` no longer
  replaces that review: it adds a second Opus pass after the first has passed, briefed with the
  first verdict and told to look for what the default tier could not see. The
  `story-review-hard` agent definition says so. Measured before: 60% of all stories carried the
  hard review, and four of them cost $32 where four default reviews of the same shape cost $3.
- **Hard-deliverable budget.** `/refine` (and the refine round inside `/sprint`) marks at most one
  `deliverable-hard` per story on its own authority; a story that seems to need two is cut too
  big and goes back to the user as a split proposal (`BLOCKED: user question` in a sprint). The
  review line needs the plausible wrong implementation named, not a topic.
- **Turn budget for deliverable agents.** Every deliverable prompt carries a budget of about 35
  tool calls; past it the agent leaves a consistent tree and returns `PARTIAL` with what is done,
  what is red and the next step. `/build` re-dispatches once with a fresh agent, a second
  `PARTIAL` is a blocker. Measured: 17 of 109 deliverable agents exceeded 40 calls and cost 40%
  of all deliverable spend.
- **`/build` orchestrates leaner.** The narrow gate (step 5) is delegated to a fresh Sonnet agent
  so suite output never enters the orchestrator's context; the story file is read once; the
  deliverable prompt is bounded (D text, files, test lines — no plan, no pasted files) and tells
  the agent not to open the story file; the Done section is bounded to 10–25 lines.
- **Tier record.** Every Done section ends with a `tiers:` line (deliverables total / hard, review
  stages, review cycles, agents dispatched). `/sprint` prints one line of tiers after refine,
  collects the lines into a `## Tier record` table in `review.md` with the question whether the
  hard review found anything new, and repeats the totals in the final report.
- **`/sprint` phase 1a says how many open questions block the start**, and recommends resolving
  them with `/refine` in planning — a sprint started before leaving the desk otherwise waits at
  that question until someone comes back.
- Analysis behind these changes: `docs/reviews/2026-09-25-sprint-token-analysis.md` in the
  marketplace repository.

## 4.3.0 — 2026-09-25

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- **`/ai-scrum:setup` offers `e2e-story` together with `e2e-all`** when the flows live in
  `e2e-all` and `e2e` is only a screen pass (screenshots + axe), and says why: without it `/build`
  falls back to the full `e2e`, which runs none of the flows a story's criteria are mapped to.
  Matches the split that tech-rules' `ui-verify` now recommends.

## 4.2.0 — 2026-09-24

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- **`/sprint` marks the sprint as running on the base branch before cutting the branch.**
  Phase 0 now sets `status: in-progress` and the `branch:` line in `sprint.md` and commits that
  one file on `branch-base` as `SNN: sprint started`, then creates the sprint branch — so anyone
  on the base branch sees that a sprint is under way and where. It is the one commit `/sprint`
  makes outside the sprint branch, allowed even when `branch-base` is in `protected-branches`,
  never pushed; the profile template's comment on `protected-branches` says so.
- **Status lines: the user is told what runs, since when, how long it took last time and where
  to watch.** New `## Status lines` section in `/sprint`: one line before and one after every
  step longer than about three minutes (the refine round, each story build, the long gate
  suite), the clock read by the shell in the same command that appends the step to
  `progress.md`, the escape (`Esc`, then `/sprint SNN`) named; the first line of the sprint
  names the phases and the progress file; a status question ("hängt das?") is answered with the
  last trail line, elapsed against expected and the background tasks alive — never with "it is
  running", never with a relaunch. Measured before: four 12–20-minute builds with one line of
  text between them, `progress.md` mentioned zero times although the README says to watch it,
  four "is it hanging?" questions in one sprint and the same question in five other sessions.
- **Regression gate split by duration; the long suite runs from the orchestrator in the
  background.** A `Bash` call ends after ten minutes and a subagent is never told when a
  background task finishes — so the gate agent runs only `build`, `test` and `e2e`, and
  `e2e-all` runs from the top-level session as one background call with `tee` into
  `SNN/gate-e2e-all.log`, after a check for leftover instances (`e2e-cleanup`, new optional
  profile key offered by setup for projects whose e2e starts an app or a server) and with a
  status line naming the log. Measured before: the gate agent's `ui:flows` hit the ceiling, was
  forced to hand back inconclusive and left an orphaned Electron instance that failed the next
  two runs with "another instance is already running".
- **The gate has a launch budget, and the attribution verdict is final.** Full suites once,
  failing tests at most twice (HEAD, merge-base), fix confirmation once per attempt, one
  relaunch for a run the environment lost — at most five, usually one; a collision with a
  stale process is not a test result; once the attribution agent has returned, no baseline
  worktree and no "one clean run to be sure". Failures the budget could not attribute are
  recorded as `unattributed` and count as a merge blocker. The gate record now carries measured
  minutes per command. Measured before: nine launches of the same 15-minute suite, and a gate
  phase as long as all four story builds together.
- **The final report ends the run.** New `## Closing the run`: before the report every agent
  has returned and every background task has finished or been stopped (`TaskStop`), gate logs
  are deleted; after it, a late task notification or agent result gets one line and no new
  work — the only exception is a result contradicting the recorded verdict, which becomes an
  `AskUserQuestion`. The report states that nothing is still running and lists the measured
  minutes. Measured before: three seconds after "Sprint abgeschlossen" a stale notification
  triggered four more suite launches and fourteen silent minutes; in another sprint a pending
  agent kept working for eight minutes after "complete".
- **Rules corrected to what the harness actually does.** "Never end a turn with waiting" now
  says _waiting for an agent_ and names the one sanctioned wait — the gate's background task,
  whose exit notification does reach the top-level session (observed 8 of 8 times); the
  watchdog rule names `ScheduleWakeup` as a no-op outside `/loop` (it answered "no pending
  wakeup to cancel" and the orchestrator ended the turn on a promise), the blocked `sleep`,
  `Monitor` dying with the turn, and polling loops. A build agent return that is neither `done`
  nor `BLOCKED` is a failed agent: re-dispatch once, never `SendMessage`, never end the turn; a
  rate limit ends the run with the reset time and the resume instruction. An interrupted
  foreground agent is detached, not stopped — never start a second build for the same story on
  top of it.
- **`/build`: a sixth delegation rule and a longer trail.** The ten-minute `Bash` ceiling and
  what a subagent does when it hits it (`TaskStop` at once, `INCONCLUSIVE`, never wait, never a
  command that may need longer, `timeout: 600000` spelled out on every verify call); the
  progress trail now also marks `verify · started/done`, `review <n> · started/done` and
  `story · done` — the stretches after the last deliverable that used to leave 15–55-minute
  gaps indistinguishable from a dead agent. Standalone `--full` runs `e2e-all` as a background
  task with a tee'd log next to the story.
- Refine: the status line counts the stories and exactly that many `Agent` calls follow in the
  same message — one call per message ran four refines one after another (20 min instead of 7).
- Sprints README rewritten around the two signals (chat status lines, `progress.md`), the gate
  log and "after the final report the sprint is over". Lands in a project after
  `/ai-scrum:setup` re-runs.

## 4.1.0 — 2026-09-23

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- **Narrow gate per story, full regression gate per sprint.** `/build` no longer runs the whole
  `test` and `e2e` suites after every story. Three new, optional profile keys:
  - `test-story` — the tests the story's uncommitted changes affect (e.g.
    `npx vitest run --changed HEAD`), run instead of `test`.
  - `e2e-story` — a template run instead of `e2e`, filled from the story's own e2e lines in
    `## Acceptance Tests`: `{files}` for one run over all of them, `{file}`/`{test}` for one
    run per line (e.g. `npx playwright test {files}`, `npm run ui:flow -- {test}`).
  - `e2e-all` — every acceptance flow, where they are a suite of their own next to `e2e`
    (e.g. `npm run ui:flows`); runs only in the sprint's regression gate.
    Missing or `none` falls back to the full `test` / `e2e` per story, so existing profiles
    behave exactly as before. A narrowed run that did not execute every test the story names is
    not green: it falls back to the full suite.
- **`/sprint` has a mandatory regression gate** (phase 2b), after the last story and before
  `review.md`: full `test`, full `e2e` and `e2e-all`, once, on the finished branch. A red result
  is checked for flakiness and for failing already at the sprint's start, then bisected over the
  story commits to the story that caused it; that story gets a fix commit on the sprint branch,
  or the failure is reported as a merge blocker. The result is recorded in `sprint.md` under
  `## Regression gate` (also the resume marker) and in a new `review.md` section.
- **`/build <id> --full`** runs the full gate once after the review cycles; without it, a
  standalone `/build` ends with one line naming the full suites still pending.
- `/refine`: e2e lines in `## Acceptance Tests` must name the real file and the literal test
  name, because `/build` now substitutes them into `e2e-story`.
- `/ai-scrum:setup` detects suggestions for the three keys (Vitest, Jest, pytest-picked/testmon,
  Playwright, `ui:flow`/`ui:flows`-style scripts) and, on an update, offers them without
  touching existing values; the report lists every key it added.

## 4.0.0 — 2026-09-07

### Changed

- **The roadmap is a one-screen map again, not a log** (breaking: the roadmap template has a
  new section layout, and `/roadmap check` rebuilds an existing roadmap into it after asking).
  The template said "this file links, it does not duplicate", but the write moments did the
  opposite: every `/sprint` appended a "Gaps/notes" paragraph, manual residue and sprint prose
  under the milestone, nothing was ever removed, and finished milestones stayed in full under
  "Current phase". Two real roadmaps had reached 800–900 lines, with the status invisible in
  them.

  The new shape has six sections with a budget each: **Where we stand** (max. five lines,
  rewritten every time — phase, current build, what finished last, the next concrete step,
  what waits on the user), **Phase overview** (one row per phase, milestones done/total),
  **Current phase** (one table row per milestone: status, sprint links, one-sentence note),
  **Open / unprioritised** (one row per idea, state one sentence, next step one command),
  **Follow-ups worth doing** (one line per small item a sprint surfaced, with its source —
  new as a standard section, it used to appear ad hoc) and **History** (finished phases, one
  row per milestone). The rules block at the top of the roadmap is gone; the rules live in
  `/roadmap`.

  Consequences for the commands:
  - `/sprint` phase 3 touches exactly three places in the roadmap: the milestone row, the
    follow-up lines, and "Where we stand". **"Gaps/notes" is abolished** — gaps, manual
    residue and criteria covered below the real surface stay in `review.md`; a gap that
    matters becomes a follow-up line or a story.
  - `/roadmap check` now also compacts: cells cut back to one sentence with a link, done
    follow-ups removed (not struck through), finished phases collapsed into History, stories
    with no home given an "Open / unprioritised" row per theme. A roadmap in the old shape is
    rebuilt into the new one on the first `check`, after an explicit yes; the paragraph
    detail is not carried over, because it already lives in the sprint reviews and in git.
  - `/roadmap plan` writes the decisions taken at the cut into `sprint.md` and the stories,
    not into the roadmap.
  - `/concept` adds one row with a one-sentence state — open points stay in the concept.

## 3.0.0 — 2026-09-07

### Changed

- **Acceptance is the test suite now, not a person with a click list** (breaking: the profile
  gains `e2e`, `ac-tests-required`, `manual-residue-allowed` and `testplan`, and loses
  `live-smoke-required` and `live-smoke-how`). A sprint used to end by handing the user a
  `testplan.md` and holding every user-facing story at `in-progress` as "built, acceptance
  pending" until they had walked it. In practice that list grew faster than anyone could walk it
  — eight milestones deep,
  with items that needed a second machine, a signed build or a specific GPU to even attempt — and
  the sprint stayed nominally open while the work had long been finished.

  So the coverage gate moved: `/refine` now maps **every acceptance criterion to one automated
  test** in a new story section `## Acceptance Tests` (level, file, test name), and `status:
ready` is refused while a criterion has neither a test nor a declared reason it cannot have
  one. The test is written by the deliverable that implements the behaviour — a trailing
  "D5 — write the tests" is called out as the anti-pattern it is, because that is the D that gets
  dropped. `/build` runs those tests as its gate (including the new `e2e` command for criteria
  about user actions), walks the mapping line by line, and sets `status: done` when they pass and
  the clean-agent review is through. Acceptance criteria are numbered `AC1`, `AC2`, … so the
  mapping can point at them, and `/roadmap plan` now cuts them as _observable facts_ — a
  criterion phrased as an intention cannot be tested by anyone and is rejected at cutting time.

  Consequences, deliberately:
  - **No story is held open for a human.** `in-progress` is now only a real blocker (red tests,
    a missing test, an e2e harness that cannot run, review-fix cycles exhausted). Anything a
    later walk-through finds is a **new** story.
  - **No milestone waits to be "accepted".** `/sprint` and `/roadmap check` set a milestone whose
    stories are all done to `done`; the user-only "accepted" marker is gone from the roadmap
    template, `/roadmap` and `/sprint`.
  - **`testplan.md` is optional and no longer a gate.** The new `testplan` profile key defaults
    to `optional`: `/sprint` writes only the criteria declared `manual residue` and skips the
    file entirely when there are none. `required` restores the old full plan, `off` disables it.
  - **`manual residue` is the bounded exception:** a criterion that cannot be automated for a
    real reason (an OS-level dialog, specific hardware, a paid external service), declared with
    that reason in the story, listed in the sprint review and in the roadmap's "Gaps/notes". It
    blocks nothing. "Hard to test" is not a reason — it is work.
  - **The clean-agent review got a new job.** Because the implementing agent also writes the
    test, the reviewer now opens each acceptance test and judges whether a broken implementation
    would make it fail — reporting tautologies, tests that mock away the thing under test, and
    skipped tests as findings. A green tautology is indistinguishable from acceptance from the
    outside, and this is the only place left that catches it.
  - **`review.md` gained an acceptance record:** per story, which test proved which criterion,
    plus the residues and any criterion covered below the real surface.

  Profile migration is done by `/ai-scrum:setup`: `live-smoke-required: true` becomes
  `ac-tests-required: true` + `ui-acceptance-required: true`, the old `live-smoke-how` value is
  offered as the new `e2e` verify command, and both old keys are dropped. Where a project has a
  user-facing surface but no e2e suite yet (`e2e: none`), the workflow says so out loud: refine
  plans the harness as a deliverable where scope allows, otherwise covers the criterion one level
  down **and** names the gap in the story and the sprint review. It never quietly becomes a
  manual step again. Stories refined before this section existed are left alone — `/build`
  verifies them against the tests that exist and notes that they predate the mapping.

## 2.1.2 — 2026-09-03

### Fixed

- **Progress trail timestamps were invented, not read — second attempt.** `/sprint` told the
  build agent to append `<YYYY-MM-DD HH:MM>` to `progress.md` without saying how to get that
  value, so the agent guessed. The first fix ("run `date`/`Get-Date`, never guess") did not
  hold: with the clock read in one step and the line typed in another, an agent still produced
  trails 30 minutes in the future and running backwards, while its own children never called
  the clock at all. The rule now lives where the agent actually works — a fifth entry in
  `/build`'s `## Delegation rules` — and the timestamp is no longer typed at all: one shell
  command per `started`/`done`/`blocked` event reads the clock and appends the line in the
  same step (`Add-Content … (Get-Date …)` / `echo "$(date …)" >>`), run immediately before and
  after each `Agent` call. `/sprint` only hands over the progress-file path and, after each
  story, checks the new lines for monotonic, not-in-the-future timestamps and records a
  violation as a review finding instead of fixing it by hand.

## 2.1.1 — 2026-08-20

### Fixed

- **Progress trail timestamps were invented, not read.** `/sprint` told the build agent to
  append `<YYYY-MM-DD HH:MM>` to `progress.md` without saying how to get that value, so the
  agent guessed — off by hours in practice. It now must run `date` (or `Get-Date`) and use that
  output instead of estimating, and it logs a `started` line right before delegating each
  deliverable in addition to the `done`/`blocked` line after, so `progress.md` also shows how
  long each deliverable actually took.

## 2.1.0 — 2026-08-19

### Added

- **`progress.md` per sprint.** The build agent appends one line per finished deliverable to
  `<sprints>/SNN/progress.md`, and the sprints README says to watch it. A sprint runs for hours
  and is otherwise indistinguishable from a dead one in the working tree — which is exactly how a
  stuck agent used to go unnoticed for an hour or more.

### Fixed

- **Builds no longer hang silently.** `/build` delegated with "no `run_in_background`" back when
  foreground was the default; today an omitted flag means _background_, and a background child
  never wakes its caller — completion notifications reach the top-level session only, never a
  subagent. So the build agent would end a turn with "waiting for D2 and D3", which is not a pause
  but its final answer, and the story stopped there. Every `Agent` call in `/build`, `/sprint`,
  `/refine` and `/concept` now spells out `run_in_background: false`, and a new
  `## Delegation rules` section in `/build` states the three consequences: never background a
  child, never end a turn with "waiting", and parallelism is several foreground calls in ONE
  message (which run concurrently _and_ block) — never background plus polling. Measured over five
  real sprints: 71 idle turns, 1765 minutes of dead time, one of them 111 minutes after all three
  children had already finished.
- **No more improvised watchdogs.** `/sprint` now states that `ScheduleWakeup` is rejected outside
  `/loop` mode and `TaskOutput` cannot resolve a subagent id — both fail with an error instead of
  protecting the run. Orchestrators had started answering that by spawning dummy `noop` agents just
  to wake themselves, then mistook the dummy's completion for the real build's.
- **A failed agent is no longer treated as a finished one.** Reports that come back empty, say
  "terminated early" or name an API error (`529 Overloaded`) mean nothing was delivered: `/build`
  now inspects the working tree for partial edits and re-dispatches that deliverable once.

### Changed

- **The agent tier is pinned, never inherited.** An `Agent` call without `model` does not take the
  command's frontmatter — it takes the _session_ model and hands it down its whole subtree, so a
  session switched to Opus mid-run silently re-tiers every agent below it at roughly five times the
  price. Default-tier deliverables, story builds, test-plan writing and `Explore` research now pass
  `model: "sonnet"` explicitly; the hard tier stays exactly where `## Model Hints` puts it. Across
  the five sprints that were measured, Opus was 46% of the turns and 76% of the bill, and the same
  sprint shape cost ~$255 per story with an inherited Opus tree against ~$63 with a pinned default.
  `/sprint` also tells the user not to switch the session model mid-sprint.
- **Agent reports are capped.** Deliverable agents return at most 10 lines, story builds at most 20,
  reviewers return `file:line` pointers instead of pasted code — because everything an agent returns
  stays in its caller's context and is re-read on every turn it has left. The same reasoning is now
  spelled out for the orchestrators themselves: `/build` and `/sprint` delegate reading instead of
  opening source files, and each verify command runs once rather than being repeated on an untouched
  tree. The eight longest-lived agents grew to 250k-460k context and accounted for 29% of all cached
  input over two days.

## 2.0.1 — 2026-08-18

### Added

- **`/concept` document format is sharper.** Scope is now three lists instead of one: in-scope for
  v1, deliberately-not-in-v1 _with the rationale for the deferral_, and permanent non-goals with
  their reason — a permanent no that is written down stops being re-proposed every few months. The
  decision table gained a rationale column, and a `Tech decisions` table (area / choice / rationale)
  is written where a concept fixes technology, omitted where it adds nothing to the stack.
- **Open points are resolved inline.** When the user answers one during the review loop, the answer
  goes into the section it belongs to and the item leaves the list, instead of the document carrying
  two truths. The list shrinking to nothing is what a decided concept looks like.
- **`/ai-scrum:setup` checks `.gitignore` in both directions** and reports both lists, in `check`
  mode too, without ever editing the file. Ignored-but-must-not-be was already covered for
  `.claude/`; the new direction is generated data that is _not_ ignored — build output, dependency
  folders, test and screenshot artefacts, seeded fixture and demo-data folders, `.env*`, per-user
  editor state — each named with the line that would cover it.
- **Optional `changelog-path` profile knob** for a user-facing changelog (`version.md`,
  `CHANGELOG.md`). When set, `/build` requires an entry per user-facing feature or fix under
  `# Features` / `# Fixes` of the current version section, and `/sprint` sweeps the sprint for
  missing ones and records a late addition in the review. House style is documented in the profile
  template: appended only, short, punchy, a little funny, in `doc-language`, no entries for tests or
  refactors. Default `none` keeps the rule dormant.

## 2.0.0 — 2026-08-13

The workflow now lives in the consuming repository instead of the plugin. A project that has
run setup works for everyone who clones it — no marketplace, no plugin, no install step. The
plugin is only needed to put those files there and to update them.

### Changed (breaking)

- **The plugin ships one command: `/ai-scrum:setup`.** `refine`, `build`, `sprint`, `roadmap`
  and `concept` are no longer plugin commands; they are payload under
  `templates/workflow/` that setup copies into `.claude/commands/`. In a project they are
  called **without the namespace**: `/refine 042`, `/build 042`, `/sprint S03`.
- The two agents `deliverable-hard` and `story-review-hard` move the same way, into
  `.claude/agents/`. Their names are unchanged, so `subagent_type` markings in existing
  stories keep working.
- **After updating, run `/ai-scrum:setup` once per project** — otherwise the workflow commands
  are gone with the old plugin version.

### Added

- Setup installs and updates the workflow files, and records version plus a `git hash-object`
  hash per file in `.claude/ai-scrum.lock`. On the next update an untouched copy is replaced
  silently, an edited one is diffed and you are asked before it is replaced.
- Every installed file carries an `<!-- ai-scrum:managed <version> -->` marker, so its origin
  is obvious in the project.
- Setup warns when `.claude/` is git-ignored, which would keep the workflow from reaching the
  rest of the team, and reminds you to commit what it wrote.
- `scripts/validate.ps1` validates the workflow payload like real commands and agents
  (frontmatter, agent name = file name) and rejects a payload file that uses
  `${CLAUDE_PLUGIN_ROOT}` or lacks the managed marker.

### Removed

- The migration step that deleted pre-plugin file copies of the workflow. Those files now sit
  at the same paths setup writes to, so they are handled by the diff-and-ask path instead.

## 1.0.1 — 2026-08-12

Cost and correctness pass, derived from measuring a real 15-deliverable build session
(21 agents, 139M tokens). Two thirds of that bill were cache reads — context re-read on every
agent turn — and the most expensive agent of the run existed only to repair an acceptance
criterion that had never become a deliverable.

### Added

- **Coverage gate in `/ai-scrum:refine`** (new step 5): every acceptance criterion must be
  covered by at least one deliverable before `status: ready`. An uncovered criterion is
  invisible during the build — all Ds tick green — and only surfaces in the final code review,
  where the repair cycle costs more than the implementation agents together.
- `/ai-scrum:build` re-checks the same coverage as a precondition and sends the story back to
  refine instead of building around the gap.

### Changed

- `/ai-scrum:refine`: deliverables now name the files they touch, plus the file to mirror
  where they follow an existing pattern. Added a size cap — a D over ~8 files, or spanning
  more than one layer, gets split (two agents at 30 turns cost less than one at 65).
- `/ai-scrum:build`: the implementing agent is told to start from those files instead of
  surveying the repo, and now records which files each D changed.
- `/ai-scrum:build`: the code reviewer receives that deliverable → changed-files mapping, so
  it goes straight to the relevant code instead of rediscovering it from the diff.
- `deliverable-hard`: same start-from-the-named-files binding — thinking the named risk
  through is what the tier is for, re-deriving the file layout is not.
- Story template: deliverables carry their files, and the coverage rule is stated where the
  deliverables are written.

## 1.0.0 — 2026-08-04

First release. Extracted from the Hantsch-MMO project's `.claude/` setup and generalised so it
can be used and updated across projects.

### Added

- Commands `setup`, `refine`, `build`, `sprint`, `roadmap`, `concept`.
- Agents `deliverable-hard` and `story-review-hard` (Opus + high effort, opt-in per deliverable
  via `## Model Hints`).
- Project profile `.claude/ai-scrum.md` — verify commands, paths, branching, acceptance policy,
  doc language, context files. Written by `/ai-scrum:setup` with auto-detection for .NET, Node,
  Python, Rust, Go and Factorio-mod projects.
- Project templates: story, sprint, roadmap, docs index, requirements/sprints workflow READMEs,
  story history index.
- `/ai-scrum:setup check` — report-only mode.
- Migration of pre-plugin file copies (`.claude/commands/{refine,build,sprint,roadmap,concept}.md`
  and the two agent files), with confirmation before deletion.

### Changed from the original project setup

- All process files are English; artifacts are written in the project's `doc-language`
  (default `en`).
- Project-specific details that used to be hardcoded (solution name, build command, engine MCP,
  frozen client path, determinism rules, skill names) now come from the profile and `CLAUDE.md`.
- The P1 (UI acceptance) and P2 (live smoke) rules became profile switches instead of always-on
  rules.
- Commands are namespaced: `/ai-scrum:refine` instead of `/refine`.

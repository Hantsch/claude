# Changelog — scrum-cockpit

All notable changes to this plugin. Versions follow [semver](https://semver.org/):
**major** = a project has to change something after updating, **minor** = new capability,
**patch** = wording/fix only.

Write every change under `## Unreleased` while you work. On merge to `main` the release
workflow promotes that section to the new version number — and refuses to release while it
is empty, so no version ever ships without notes.

## Unreleased

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

## 1.8.0 — 2026-12-13

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->
- scrum-cockpit: the parser knows a card's column: intake items carry `column` (`konzept` or `bereit`), `withIntakeColumn` sets it, and ORDER.md may name `## Bereit`, `## Konzept` and `## Offen` sections that `scan` returns as `Idea.column`.
- scrum-cockpit: the parser reads the plan results in `<intake>/plans/` as `Snapshot.plans` (`parsePlan`, hints in `plansSkipped`) and gives `asksFolder`.

## 1.7.1 — 2026-12-13

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- A story's `doneOn` carries the clock time of its sprint's last trail line (`2026-12-13T14:37`), and
  `lastRelease.date` the clock time of the changelog heading (`## 0.26.0 — 2026-12-13 18:05`) or, for
  a day-only heading, of the loose release tag written that day, so a sprint done after a release of
  the same day no longer counts as released.

## 1.7.0 — 2026-12-12

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- An intake item's `story:` may name several stories (`612, 615`): `IntakeItem.storyIds` lists them, `story` stays the first, and the scan fills `IntakeItem.stories` with each one's title, status, sprint and `doneOn` — found as an open story, a done file or only its `done/INDEX.md` line, `042` the same as `42`, `unknown` when it is nowhere. `doneOn` is the day its sprint ended (the last dated line of that sprint's `progress.md`), read only for the sprints the stories name; `sprintDoneOn` is the pure reader.
- The scan reads the idea files of a project (`ideas-path`, no default) into `Snapshot.ideas` — id, title, summary, date, intake id and the stories with status, sprint and `doneOn` — and names a file it cannot read in `Snapshot.ideasSkipped`. `parseIdea` is the pure reader.
- `Snapshot.lastRelease` is the project's last release from its user-facing changelog (`changelog-path`, `CHANGELOG.md` without the key): the topmost version heading and its date, in `version-section` style only a tagged one. `parseLastRelease` is the pure reader. The band and the pane do not show either yet.

## 1.6.0 — 2026-12-11

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- The scan reads the intake of a project (ai-scrum's `intake-path`, default `docs/intake`) into `Snapshot.intake` — id, title, status, source, story, created, the optional `rank`, the text — and names a malformed file in `Snapshot.intakeSkipped` instead of failing. `intakeFile` is the pure function that turns an idea into the name and text of its intake file (same id, same name; a hostile id or title cannot leave the folder or add a field). The band and the pane do not show the intake yet.
- The scan counts the friction notes of a project (ai-scrum's `friction-path`, default `docs/friction.md`): `Snapshot.friction` is `{ count, recent }` with the number of notes and the newest 5, newest first; `parseFrictionLine` is the pure parser. A project without the file scans as before.
- `Snapshot.intakeFolder` (the intake folder from the project root) and `Snapshot.intakeKnown` (it holds ai-scrum's README), and `intakeFile` takes an optional `rank` that becomes the file's `rank:` line, so a bridge can pass on the order the sender gave.

## 1.5.0 — 2026-12-09

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- The scan now reads a story in full (its sections as structured blocks), the finished stories
  from `done/INDEX.md` (wrapped lines included), the design prototypes of the profile's
  `prototypes-path` with the stories they belong to, and what a project's ai-scrum files weigh.
  The band and the pane look the same; the count of finished stories now includes stories whose
  file was cleaned up and that only `done/INDEX.md` still lists.

## 1.4.0 — 2026-11-03

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->
- **A calm idle view.** When no sprint and no phase-4 step runs, the pane is one card of short
  rows — Stage, Phase, Release, Tech debt, Architect, Backlog, Next — each a number against its
  threshold, with a button only where something is due. The roadmap's "Where we stand" text, the
  "Waiting on you" card and the per-story "Next" list are gone; the stories are under a folded
  **Backlog** row (`23 open · 4 ready · 6 unplanned`), with their Refine/Build buttons when
  unfolded.
- **Stage** row: the profile's `## Stage` `stage` (`live (default)` without it) and the advice
  `/roadmap check` wrote under the roadmap's `## Stage`; unfolded, its signals and each advice
  with its command as a button.
- **Tech debt** row: the roadmap's `## Tech debt` items (also the older "Follow-ups worth doing")
  plus open stories with `kind: debt`, against `tech-debt-limit` (default 10) — amber from 80 %,
  red at the limit with a **Plan tech-debt cleanup** button (`/roadmap plan debt`).
- **Architect** row: stories done (from `done/INDEX.md`) since the newest
  `<architecture-path>/<date>-solution-review.md`, against `architect-review-every` (default 20,
  0 hides it); when due, an **Architect review** button (`/solution-architect`), or
  `needs tech-rules (/tech-rules:setup)` where the skill is not installed.
- **Next** row: the planned sprint with **Start SNN**, or **Plan next sprint** (`/roadmap plan`).
- **Release** row: the last verdict in a few words; a new `releasable: not tracked` verdict
  (stage prototype or mvp, `/sprint` skipped the check) is drawn dim, not amber, and not named in
  the band.
- The band adds one amber line when tech debt is at its limit or an architect review is due.
- The Agents card is left out when there is nothing to list.

## 1.3.1 — 2026-11-02

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->
- **A refine round written as a range is read whole.** A trail line `refine · 001-007 · started`
  counted only 001 and 007, so the refine card said `0/2 refined` and the Agents card treated the
  other stories' agents as unrelated. Ranges are now expanded.
- **The Agents card's count includes every running agent it lists**, not only the refine round's.

## 1.3.0 — 2026-10-30

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->
- **The cockpit follows a sprint to its end.** Phase 4 of `/sprint` (roadmap check, release
  check) runs after the sprint is archived and marked done; the cockpit now reads it from
  `.git/ai-scrum/trail.md` (ai-scrum 4.10) and keeps the sprint in focus with a new **Release**
  step: the running check, its start and the log to watch, and a Resume button when it stopped.
- **The release verdict and its record.** A Releasable card shows the last
  `releasable: yes | NO | UNVERIFIED` line in green, red or amber, and the record from
  `.git/ai-scrum/release-checks.jsonl` (`record: 3 green cycles in a row · 1 missed`). A missed
  verdict — yes, then GitHub went red — is shown in amber, in the band too.
- **A Release check button** runs `/release-check` with its own model and effort; hidden while a
  check runs.
- **Settings show the profile's `## Release` keys** (read-only), and point at `/ai-scrum:setup`
  when the profile has none.

## 1.2.0 — 2026-10-29

- The sprint card with its story chips now sits above the build card. The build card's story title
  unfolds on a click to the story's requirement and acceptance criteria.

- A settings pane (`/scrum settings`, or **Settings** in the pane) shows and changes the profile's
  branching: base branch, sprint branch or direct commits on the base (ai-scrum's new
  `sprint-branch`), the sprint branch's name, commit per story and the protected branches. It is
  the cockpit's only write, one profile line at a time, and locked while a sprint runs. The
  heading card shows the branching in one line.

## 1.1.0 — 2026-10-28

<!-- Add your changes here as '- ...' items. A release is blocked while this section is empty. -->

- The pane is now a stack of cards that follows the sprint's phase. A heading card shows the phase,
  the current milestone, a step bar (Clarify, Refine, Build, Gate, Review) and the sprint's progress,
  as a ring where the surface can draw one.
- During refinement the stories still refining come first, each with its agent's run time and current
  tool call, at most eight rows, then a count. Refined stories shrink to a list of ids. Agents are
  counted, with the longest-running one named.
- During the build one story is in focus: its deliverables, then verify and review, with the current
  step outlined and its start time. Below it are the agents working on it as a tree (the builder and
  the agent it spawned), and the age of the last trail line. The rest of the sprint is a row of story
  chips with an estimate of the time left.
- An agent with no tool call for three minutes is marked quiet, and a trail silent for fifteen
  minutes turns amber.
- "Waiting on …" lines from the roadmap's "Where we stand" get a card of their own.
- The band names the phase and the focus story's step (`S14 Build 4/12 · 026 D4/5`).
- Phase, focus story and step are read from the sprint's `progress.md` trail, whose line format
  ai-scrum's `sprint.md` and `build.md` fix. An agent is matched to a story by the id in its
  description or prompt, or by the agent that spawned it.

## 1.0.0 — 2026-10-28

- First release. A band above the prompt with the current milestone, the sprint and its story
  count, the running subagents, and an update hint when the project's ai-scrum or tech-rules copy
  is older than the installed plugin (with a button that runs its setup) or the plugin is older
  than the marketplace.
- `/scrum` opens a pane: versions, "Where we stand", milestones (unplanned ones with a
  `/roadmap plan` button), the sprint with its stories, deliverable counts and last trail line
  (start or resume button), stories in no sprint (refine or build button), open topics and
  follow-ups.
- Live subagents: type, task, model and effort, run time and the tool call they are on; a running
  one opens its transcript on press.
- Buttons run the project's own commands as if typed, so model and effort come from the command's
  frontmatter; the label shows them.
- Reads the template layout and the drift seen in real projects: milestone ids like `11.5`, an
  `accepted` status, a roadmap row that lags its running sprint, and the pre-4.0 roadmap with one
  `### M5 — …` heading per milestone.

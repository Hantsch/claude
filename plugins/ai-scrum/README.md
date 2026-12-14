# AI Scrum

A spec-driven, agent-orchestrated Scrum workflow for Claude Code. Every artifact lives in the
repository — no plan mode, no external plan files, no reliance on memory. **The workflow itself
lives there too:** the plugin installs it into the project, so anyone who clones the repo can
run it without installing anything.

```
/concept <topic>       requirements interview  -> docs/concepts/<topic>.md
/roadmap check         drift check             -> docs/ROADMAP.md kept honest
/roadmap plan          cut the next sprint     -> story drafts + sprints/SNN/sprint.md
/refine <id>           plan a story  (Opus)    -> Plan + Deliverables + AC -> test mapping
/build <id> [--full]   implement it  (cheap)   -> code + tests + narrow gate + clean review + Done
/sprint <id>           run a whole sprint      -> branch, all stories, core gate (timed), review.md, releasable
/release-check [base]  will the PR + release pass -> merge into the release branch, every CI step, yes | NO | UNVERIFIED
/design-review [scope] screens vs design system -> screenshots, verdict per screen, report + proposed stories

/ai-scrum:setup        install / update        -> the seven commands above, four agents, profile + docs
```

The plugin ships exactly one command — `setup`. Everything else is payload it copies into your
project.

## Install

Once per machine, for whoever installs or updates the workflow:

```
/plugin marketplace add Hantsch/claude
claude plugin install ai-scrum@hantsch --scope user
```

Install user-scoped on purpose: project scope is what triggers the `Unknown command` failure
described below.

Then, in every project that should use the workflow:

```
/ai-scrum:setup
```

Setup surveys the project, suggests build/test commands from what it finds, asks about the few
things it cannot know, and writes `.claude/commands/`, `.claude/agents/`, `.claude/ai-scrum.md`
and the missing `docs/` scaffolding. **Commit those files** — from then on every collaborator
has `/refine`, `/build`, `/sprint` and friends by cloning, with no plugin, no marketplace and
no install step. `/ai-scrum:setup check` reports without changing anything.

Later, to pull a newer version of the workflow into the project:

```
/plugin update ai-scrum
/ai-scrum:setup
```

If `/ai-scrum:setup` comes back as `Unknown command` — especially in the VS Code extension while
the same command works in a terminal — see
[Troubleshooting](../../docs/troubleshooting.md). The usual fix is
`claude plugin install ai-scrum@hantsch --scope user`.

## What lives where

| | lives in | owned by |
| --- | --- | --- |
| The process (commands, agents) | `.claude/commands/`, `.claude/agents/` **in your repo** | the plugin, refreshed by `/ai-scrum:setup` |
| Project **facts** (build/test commands, paths, branch base, acceptance policy) | `.claude/ai-scrum.md` | `/ai-scrum:setup`, editable by hand |
| Project **rules** (architecture, guardrails, conventions) | `CLAUDE.md` + skills | the project; the commands read them, never write them |
| What waits on **you** (a decision, a manual check, a merge) | `docs/asks/`, one card each | the commands write them, you answer them |
| Design **prototypes** of a story (clickable drafts of a screen or flow) | `docs/prototypes/`, one folder of static pages each, named in the story's `prototypes:` line | you; `/refine` reads them before it plans |

Nothing project-specific is baked into a command — that is what makes the same eight files work
in every repository, and what lets an update replace them wholesale.

Each installed file carries a marker (`<!-- ai-scrum:managed <version> ... -->`) and a hash in
`.claude/ai-scrum.lock`. On the next `/ai-scrum:setup`, an untouched copy is replaced silently;
one you edited is diffed and you are asked first. Local adaptations belong in
`.claude/ai-scrum.md` or `CLAUDE.md`, not in the workflow files.

## The loop

```
concept ──► roadmap plan ──► story (draft) ──► refine ──► build ──► done
                 ▲                                                  │
                 └──────────── sprint review / roadmap check ────────┘

              sprint = clarify -> refine all -> build all -> regression gate -> review.md -> releasable
```

- **Small deliverables, each with its own test.** Refine cuts a story into `D1…Dn` and maps
  every acceptance criterion to the test that will prove it; build pulls them through in one go,
  test included, and `## Done` records which test proved which criterion.
- **Acceptance is the suite, not a click list.** A story is `done` when its criteria's tests pass
  and the review is through — no manual round behind it, nothing held open for someone to walk.
  See [Acceptance is the test suite](#acceptance-is-the-test-suite).
- **Whoever implements does not verify.** Build always delegates the code review to a fresh
  agent that sees only spec + diff, and reports PASS/FAIL/UNCLEAR with evidence. Who runs on
  which tier is in [Who runs what](#who-runs-what).
- **Reuse, not copies.** Refine names the helper a deliverable reuses, and a shape that already
  exists twice is extracted before it is used a third time. Deliverable agents stop on a copied
  shape, tests are named after behaviour rather than stories and use the profile's
  `test-support` first, and the review flags copied blocks and comments that narrate history.
- **A pipeline starts from one that works.** A deliverable that creates or changes a CI, release,
  packaging or deployment pipeline names its `Reference:` — a pipeline of the same kind that
  already runs green, in this repository or a neighbouring project — and lists every difference
  with its reason. Build copies it and the review checks the differences. No reference found is a
  question to the user, never a fresh design.
- **Findings leave the review.** A finding left unfixed becomes a tech-debt line in the roadmap
  or a story draft, never a list that stays in `review.md`. Tech debt is counted, not aged out:
  at the profile's `tech-debt-limit`, `/roadmap plan debt` cuts a cleanup sprint. `/roadmap
  check` moves concepts whose milestones are all `done` to `systems/`. A story that changes a documented system updates that system's doc too.
- **A sprint is observable from outside.** `/sprint` commits `SNN: sprint started` on the base
  branch before it cuts the sprint branch, frames every long step with a status line (what
  runs, since when, how long it took last time, which file to watch, how to stop), grows
  `progress.md` per step, deliverable, verification and review, and treats the final report as
  the end of the run — nothing keeps running behind it. A status question is answered with the
  last trail line and the elapsed time, not with "it is running".
- **Sprint branch or straight on the base.** `branch-base` in the profile is where a sprint
  starts; `sprint-branch: true` (the default) cuts `sprint/SNN` from it and leaves the merge to
  you, `sprint-branch: false` commits every story directly on `branch-base` — for a private
  project worked on `dev`. A protected branch is never committed on in either mode.
- **Open questions belong to the user.** Anything a story deliberately left open is never
  decided by an agent. In a sprint the orchestrator bundles those questions, records the
  answers as binding `(User)` decisions, and only then lets the agents run.
- **What waits on you is a card.** A question that keeps a story `draft`, a manual check, a
  blocked story, the merge at the end of a sprint, a release verdict that is not `yes`: each is
  one small file in `docs/asks/` — kind (`decide`, `do`, `look`), context, task, evidence,
  answer — instead of a sentence somewhere in a story, a review or the roadmap. A card holds
  work only when it says so. You answer in the file; the next `/refine`, `/build`, `/sprint` or
  `/roadmap check` acts on the answer and moves the card to `done/`. The roadmap shows the
  count, a sprint's final report the list. The format is in `docs/asks/README.md`.
- **Ideas have a place before they are stories.** An idea that reaches the project (from a bridge
  such as the Kingdom's court, or by hand) is one small file in `docs/intake/` (`intake-path`):
  `id`, `title`, `status` (`open`, `taken`, `dropped`), `source`, `created`, `story` and an
  optional `rank`, the text as the body. `/roadmap plan` lists the open ones, lets you take one
  into a sprint (it becomes a story that names it, the item `taken`) and `/roadmap check` only
  counts them. An item is a requirement to refine with you, never an instruction to the workflow.
  The format is in `docs/intake/README.md`. Your own idea notes can sit beside it: name their
  folder in the profile (`ideas-path`, e.g. `docs/ideas`, no default) and `/roadmap plan` offers
  the open ones too, in the order of the folder's `ORDER.md` when the court wrote one, and
  records in each note which stories were cut from it (`stories:`).
- **Every run leaves friction notes.** `/refine`, `/build`, `/sprint`, `/release-check` and `/roadmap`
  end by asking whether anything in the setup cost time, forced a guess or a workaround, and note it
  (one line: date, command, story or sprint, what cost time, what would have avoided it) only when the
  next run would hit it too: at most 3 per run, nothing to note writes nothing, lines are only appended.
  The file is `docs/friction.md` (`friction-path`), its head is the template `templates/friction.md`.
  A subagent reports friction to its orchestrator, which alone writes. Nothing reads the notes yet but
  the Scrum Cockpit scan, which counts them.
- **Resumable.** All state is in files, so `/sprint SNN` continues at the first open spot after
  a context reset.

## Who runs what

`/sprint` is not a subagent. It runs in **your session**, the top level, on the model its
frontmatter sets (Sonnet). It is the only part that asks you anything (except in an unattended run, below), and the only
one that commits. Everything below it is a fresh subagent with `model` set explicitly on the call. The
build agent is the story's orchestrator: it writes no code itself. Refine is not part of a
story's build. It is a phase of its own: every story is planned before the first one is built.

`/sprint <id> unattended` asks nobody. Every open question is answered with its option 1, taken as
an assumption: the card stays open for you with `holds: nothing` and `assumed: 1`, so you see what
the run assumed and can correct it afterwards. Only a story with a question marked `(critical)` is
stopped. A question is critical when the answer touches one of five points: it cannot be taken
back; it spends money; it concerns privacy or security; it concerns the machines the project runs
on or deploys to; it changes behaviour the users rely on.

### The agent graph — one sprint, two stories

```
/sprint S07                      your session · Sonnet · orchestrator, asks you, commits
│
├─ refine 042                    Opus · plans the story into its file      ┐ all in one
│  └─ Explore / Plan             Sonnet · research (Opus for architecture) │ message,
├─ refine 043                    Opus                                       ┘ concurrent
│  └─ Explore / Plan
│
├─ build 042                     Sonnet · story orchestrator, writes no code
│  ├─ D1                         Sonnet · one deliverable plus its tests
│  ├─ D2                         Sonnet · concurrent with D3 only if their files are disjoint
│  ├─ D3 → deliverable-hard      Opus · high · at most one per story, chosen by refine
│  ├─ verify                     Sonnet · narrow gate + acceptance walk, changes no file
│  ├─ review 1                   Sonnet · clean agent: spec + diff → PASS / FAIL / UNCLEAR
│  ├─ fix                        Sonnet · a confirmed finding is fixed like a deliverable
│  └─ review 2 (hard)            story-review-hard · Opus · high · only if the story is marked
│
├─ build 043                     Sonnet · strictly after 042, it may build on it
│  └─ …
│
├─ gate                          background Bash in your session, not an agent · build, full test,
│                                e2e-core · timed against gate-budget (10 min)
├─ gate repair                   Sonnet · only on red, once, at most gate-budget minutes:
│                                flaky / fixed from the sprint's diff / open
└─ testplan                      Sonnet · only with `testplan: required`
```

The tree is three levels deep at most. Run outside a sprint, the same pieces run one level
higher: `/refine` runs in your session on Opus with high effort, and `/build` runs in your
session on Sonnet as the story orchestrator. In a sprint the refine agent is pinned to Opus
too, but its effort is not set on the call.

| Agent | Gets | Returns |
| --- | --- | --- |
| refine | the story, linked docs, `CLAUDE.md`, the profile's context files | `ready` or `BLOCKED: …`, the plan in ≤ 5 lines, decisions, a `tiers:` line |
| build | the story file, read once | ≤ 20 lines: result, commit message, decisions, `tiers:` |
| deliverable | one D's text, its files, its test lines. It does **not** open the story file | ≤ 10 lines, or `PARTIAL` after ~35 tool calls |
| verify | the filled-in verify commands and the `## Acceptance Tests` lines | ≤ 15 lines: per command green/red, per criterion its test |
| review 1 | the story file, the diff, the D → files map, the test mapping | verdict + findings as `file:line` |
| review 2 | the same, plus review 1's verdict and the named risk | verdict + findings, only what review 1 could not see |

### The pipeline

```
phase 0    `S07: sprint started` on branch-base ─► cut the sprint branch (sprint-branch: true)
           ─► merge origin/<release-branch> in, if it has commits (a conflict stops here)
phase 1a   open questions of all stories ─► you, bundled ─► recorded as binding (User) decisions
phase 1b   refine every draft story, concurrently ─► ready | BLOCKED: user question
           (one follow-up round) ─► one line of tiers: the last moment to stop the run
phase 2    per ready story, in list order:
             build ─► D1 ─► D2 ─► … ─► verify ─► review 1 ─┬─► [review 2 hard] ─► Done
                                          ▲                 │
                                          └── fix ◄─────────┘ findings, ≤ 3 cycles in all
           ─► the orchestrator commits `042: …`, or `WIP 042: blocked — …`
phase 2b   regression gate: build + test + e2e-core on the finished branch, timed against gate-budget
           red ─► one repair, ≤ gate-budget min (flaky / fixed / open) ─► fix commit, or a merge blocker + story
phase 3    review.md · testplan.md (manual residue only) · roadmap ─► `S07: sprint review + roadmap`
phase 4    roadmap check (agent) ─► [solution review (Opus) when the check newly asks for one]
           ─► release branch merged in again ─► /release-check sprint on the merge, last
           red ─► fix (≤ 2 rounds) ─► `releasable: yes | NO | UNVERIFIED` heads the report; nothing committed after
```

A deliverable that comes back `PARTIAL` goes to one fresh agent with the partial report. A second
`PARTIAL` is a plan gap and blocks the story. A blocked story does not stop the sprint: its partial
work is committed as `WIP`, and stories that depend on it are skipped.

### Where the acceptance happens

No agent signs a story off at the end. Acceptance is a chain, and every link in it is a fresh agent
that did not write the code:

1. **Refine** maps every acceptance criterion to a deliverable and a named test. No `ready`
   without that, and `/build` checks it again before it starts.
2. **The deliverable** writes that test as part of the behaviour, not as a later D.
3. **Verify** runs exactly those tests and walks the mapping criterion by criterion. A named test
   that did not run is not green.
4. **Review 1** judges every criterion with evidence, and opens every test to ask whether a broken
   implementation would make it fail.
5. **Review 2** runs only where refine could name the plausible wrong implementation that passes
   the tests and a default review. It looks for that implementation, not for review 1's list
   again.
6. **The regression gate** proves the core journeys with all stories in, once, on the finished
   branch. Every flow of the product is proven in the release prep (`/release-prep`,
   tech-rules), before a release.

### Why it is wired like this

- **Tiers are chosen in advance, set on every call, and budgeted.** An `Agent` call without an
  explicit `model` takes the *session* model and passes it down its whole subtree. A session
  switched to Opus mid-run would re-tier everything below it at roughly five times the price,
  without any visible sign. So Sonnet is set on every call, refine marks at most one
  `deliverable-hard` per story with a one-sentence reason, and build may not escalate on its own.
  Every Done section ends with a `tiers:` line, and the sprint review collects them into a tier
  record. That record is the number to watch when tuning the budget.
- **Everything is delegated in the foreground.** A background task's completion notification
  reaches only the top-level session, never a subagent. A build agent that backgrounds a
  deliverable and waits for it would wait forever. Every delegation passes
  `run_in_background: false`. Parallel work is several foreground calls in one message: they run
  concurrently and block until all of them return. The background tasks of the run are the
  regression gate and the release check, one at a time, started from your session because a
  subagent is never told when a background task ends.
- **Context is the cost.** An agent re-reads its whole context on every turn. So orchestrators
  read no source files, deliverable agents get only their D and never the story file, suite
  output stays in the verify agent, and every return has a line limit.

## What setup creates in a project

```
.claude/
  commands/                    the workflow, plugin-owned
    refine.md  build.md  sprint.md  roadmap.md  concept.md  release-check.md  design-review.md
  agents/
    deliverable-hard.md  story-review-hard.md  design-reviewer.md  design-system-author.md
  ai-scrum.md                  project profile (facts, versioned)
  ai-scrum.lock                version + hash per managed file
docs/
  README.md                    docs index (only if absent or plugin-generated)
  ROADMAP.md                   the one status/planning source (only if absent)
  requirements/
    _TEMPLATE.md  README.md    story template + workflow doc
    done/INDEX.md              story history, one line per story
  sprints/
    _TEMPLATE/sprint.md        sprint template
    README.md  done/           workflow doc + archive
  asks/
    README.md  done/           cards: what waits on you, one file each + the closed ones
  intake/
    README.md                  the ideas that reach the project, one file each
  friction.md                  the friction notes of finished runs, appended only
  concepts/  systems/          designed vs. implemented
```

Project-owned folders (`wiki/`, `adr/`, `features/`, `design/`, …) are never touched. On an
update, plugin-generated templates and READMEs are refreshed; stories, sprints, roadmap content
and your `## Notes` never are.

Setup checks `.gitignore` in both directions and reports what it finds, without ever editing the
file: `.claude/` and the docs paths **must not** be ignored, or the workflow and the stories never
reach anyone else; generated data — build output, dependency folders, test and screenshot
artefacts, seeded fixture or demo-data folders, `.env*` — **must** be, or it turns into merge
conflicts nobody can resolve and can carry real content into a public repository.

## Changelog DoD (optional)

`changelog-path` in the profile points at a **user-facing** changelog (`version.md`,
`CHANGELOG.md`) — not the git history. When it is set, `/build` requires an entry for every
user-facing feature or fix (change type `feat` / `fix` / `perf`) **in the open block** — the
place the release reads its notes from — and `/sprint` sweeps the sprint's stories for missing
or misplaced ones. Where the open block is, is `changelog-style`:

- `unreleased` — a Keep-a-Changelog file whose `## Unreleased` a release script promotes: notes go
  under `## Unreleased`, never into a version section.
- `version-section` — every version is a section written by hand (`# 1.22.2` / `# Fixes`): notes
  go into the topmost section while it is not on the release branch yet; once it is, the next
  note opens a new section above it.

A **published** section — on the release branch, or tagged — is never changed. House style: short,
punchy, a little funny, in `doc-language`, about what the user can now do rather than how it was
built. Tests, refactors and internal changes get no entry, and a story with no user-facing change
adds nothing.

Default is `none`, and then the rule is dormant — nothing asks for a changelog that does not exist.

## Stage — gates that grow with the project

A project that has just started has no test suite, no e2e harness and no release pipeline, and
nobody can decide on day one which of them runs where. So the profile carries a `stage`, and the
gates follow it:

| | prototype | mvp | stable | live |
| --- | --- | --- | --- | --- |
| acceptance criteria proven by tests | — | ✓ | ✓ | ✓ |
| e2e through the real surface | — | — | core journeys | core journeys |
| sprint ends with `/release-check` | — (`not tracked`) | — (`not tracked`) | ✓ | ✓ |

Three roles keep it honest, none of them expensive:

- **`/roadmap check` tracks.** At every sprint end it looks, by rule and with a few Globs, at
  what the repository has — CI, a release workflow, tags, a test suite, an e2e config — and at
  the done stories since the last solution review, the tech debt, and the minutes the last
  sprint's regression gate took against `gate-budget`. A mismatch becomes one line
  of advice in the roadmap's `## Stage`, with the command that acts on it, once — not every
  sprint. It never changes the profile.
- **`/solution-architect` decides** (tech-rules, technology-agnostic) — typed by you, or started
  by `/sprint` itself at a sprint's end when the check newly asks for a review (`architect-auto:
  false` turns that off; it then runs unattended and leaves one card if something is yours to
  apply). It reads the
  evidence, consults the project's stack skills as tech leads where a question is
  stack-specific, and writes a dated `docs/architecture/<date>-solution-review.md`: the stage,
  the core journeys, the gate set as an exact profile diff, and draft stories for what is missing.
  It also evaluates every sprint finished since its last review — what was delivered and
  blocked, the gate's minutes and results, the release verdict — and brings in the test
  engineer when a gate is red without a defect or runs over its budget.
- **`/ai-scrum:setup` applies** — it offers the newest review's profile diff as the preselected
  answers. Below `stable`, setup asks nothing about things that do not exist yet; those keys are
  written as `none` and reported as `dormant`.

A profile without `stage` runs as `live`, exactly as before.

**Tech debt** is the roadmap's `## Tech debt` section plus the open stories with `kind: debt`. It
is counted against `tech-debt-limit` (default 10) instead of being aged out; at the limit,
`/roadmap plan debt` cuts a cleanup sprint from it. The scrum cockpit shows the count, the stage
and the stories since the last solution review as one line each.

## Releasable — `/release-check`

`releasable: yes` means: open the PR, it goes green, merge it, it releases. A check on the branch
cannot promise that, because GitHub checks something else — the **merge** of the branch into the
release branch, with every step of its pipelines, on its own runner. `/release-check` rebuilds
exactly that:

1. **Base** (seconds): `git fetch`, the commits the release branch has that this branch lacks —
   usually the release commit the pipeline pushed, which nothing brings back on its own — a
   merge conflict, the release notes on the merged tree, the planned version.
2. **The merge** in a throwaway clone outside the repository, with a clean install.
3. **The step list, derived on every run** from the merged tree's CI workflows: the PR lane
   (`pull_request` workflows) and the release lane (`push` to the release branch). Every blocking
   step runs once; the publishing step is replaced by `release-plan` and `release-dry-run`; what
   cannot run here (a secret, another OS) is named one by one. No stored list, so nothing drifts.
4. **CI conditions:** `CI=true`, `TZ=UTC`, no publish credentials, a short `TEMP` on Windows.
5. **Notes and bump:** the open block is not empty when a release is due, no published section
   changed, and the planned bump matches the stories' change types.
6. **What a local run cannot show**, read from the workflow files: a release job that is not on
   the release branch yet has never run on a runner (`NO` — its first run is the release), a step
   that runs project code above its job's install (`NO`), a token on a step that builds (warning).

The verdict is one of three, and never `yes` from a subset:

```
releasable: yes · merge of 612487d into origin/main@0f1bdb8 · next release 1.2.0 (minor) · 6/6 blocking steps green
releasable: NO — missing release-branch commits: b492451 chore(release): 1.1.1 · merge origin/main into dev
releasable: UNVERIFIED — release step (needs GH_TOKEN; no release-dry-run) · add a dry-run mode to the release script
releasable: NO — release job package (deploy.yml) has never run on a runner · its first run is the release itself: name the release job it was copied from and what differs
```

`/sprint` uses it twice: part 1 at the start, merging the release branch into the work branch when
that is conflict-free (a conflict stops the sprint before any story writes a line), and
`/release-check sprint` as its very last step, in the background: the whole check except the
full flow suites, with `· flows left to the release prep: <n>` in the verdict line.

Run it yourself, without an argument, before opening a PR. Every flow of the product, whether
a pipeline runs it or not, runs in the release prep (`/release-prep`, tech-rules) before a
release; a sprint never runs them. It enforces
nothing — a **required status check** on the release branch is what stops a red PR from being
merged, and that is a repository setting `/ai-scrum:setup` recommends but never makes.

**The check checks itself, twice.**

- **Before the run:** a script, not the agent, confirms that the plan names every `run:` step
  of every PR and release workflow. A step left out makes the verdict `UNVERIFIED`; it never
  silently disappears.
- **On the next run:** every verdict leaves a line in `.git/ai-scrum/release-checks.jsonl`
  (local, never committed). The next run — so every sprint start — looks up what GitHub then did
  with that tree, PR and release, and reports
  `record: 3 green cycles in a row · 0 missed · 1 not confirmed`.
  - A **missed** one (`yes`, then red) is reported loudly, with a ready-made incident row.
  - A **not confirmed** one (`NO`, then green) shows the check being stricter than GitHub.

`commit-style: conventional` makes `/sprint` and `/build` write `feat(042): …`, `fix(042): …`,
`test(042): …` from each story's change type, and `docs(S07): …` for bookkeeping — for release
scripts that derive the bump from Conventional-Commit types, which read `042: …` as a patch.

## Design review — `/design-review`

`/build` keeps new UI on the design system while it is written; `/design-review [scope]` checks
what is already on screen. It runs in your session on Sonnet: it starts the app with throwaway
data, screenshots every screen in scope at desktop and phone width next to its archetype's
reference, runs `design-scan` for the metrics, and hands the judging to `design-reviewer` agents
(Sonnet, up to four screens each, four at a time). The result is a dated report next to the design
document — findings by rule id with `file:line` and fix, metrics against the last report, proposed
stories — and an updated inventory in the document. It changes no app code and commits nothing.

**No design system yet:** it asks you two things (keep the current look or design a new one; where
the reference lives), then starts `design-system-author` on **Opus, high effort** — the inventory,
the document with ids, archetypes and a need → component map, a dev-only reference page, a drift
scan and a `## Review capture` section that says how a review renders the app. It sets
`design-system` and `design-scan` in the profile, proposes the `CLAUDE.md` pointer, and reviews
every screen as the baseline.

## Acceptance is the test suite

**A sprint does not end with a list of things for you to click.** Every acceptance criterion is
mapped to one automated test during refine — that mapping is `## Acceptance Tests` in the story,
and no story reaches `ready` without it. The test is written by the same deliverable that
implements the behaviour, and `/build` sets `done` when those tests pass and the clean-agent
review is through. There is no approval state behind that: you read `review.md` and merge. What a
later walk-through finds becomes a new story, not a reopened one.

Three switches in the profile:

- `ac-tests-required` (default `true`) — every criterion needs a named test before `ready` and a
  passing one before `done`. Off only for spikes.
- `ui-acceptance-required` — a criterion about something the *user does* is proven through the
  real surface: the `e2e` command from `## Verify`. A console call or a renderer test with a faked
  backend is not a substitute. If `e2e` is `none`, the harness does not exist yet — refine plans
  it as a deliverable or names the gap, and never converts it into a manual step. `false` for a
  library, CLI, service or mod.
- `design-system` and `design-scan` (section `## Design`, default `none`) — where the design
  document lives and the command that finds drift from it. `/refine` plans every UI deliverable
  from the document (archetype, reference, need → component, a missing component as a kit D
  first), `/build` hands it to those deliverables, runs the scan in the narrow gate (a hit on a
  changed line is red) and has the review check the diff against it. In a project with a UI and
  no design document, refine asks before a story invents its own look; the tech-rules skill
  `design-system` starts one, and so does `/design-review`.
- `testplan` (default `optional`) — `testplan.md` is not a gate any more. `optional` writes only
  the criteria declared `manual residue`, and no file at all when there are none.

**Manual residue** is the bounded exception: a criterion that cannot be automated for a real
reason (an OS-level dialog, specific hardware, a paid external service), declared in the story
with that reason. It is listed in the sprint review, waits for you as a card and holds nothing
open. "Hard to test" is not a reason — it is work.

Because the implementing agent also writes the test, the clean-agent review has an explicit job:
open each acceptance test and judge whether a broken implementation would make it fail. A green
tautology looks exactly like acceptance from the outside, and this is the only place that catches
it.

## Narrow per story, core per sprint, everything before a release

Running every suite after every story gets slow as a project grows — hundreds of unit test files
and dozens of UI flows per story, most of them untouched by it. Running every flow at the end of
every sprint is the same mistake one level up: an hour of suite and repair per sprint, for the
two or three regressions in nine sprints that only the full run finds. So the gate is split in
three, and how long the middle one takes is tracked, not guessed:

| When | What runs | How long |
| --- | --- | --- |
| per story (`/build`) | the story's own tests and flows: `test-story`, `e2e-story` | minutes |
| per sprint (`/sprint`, after the last story) | `build`, the full `test`, `e2e-core` — the core journeys | should fit `gate-budget` minutes (default 10); tracked every sprint, the solution architect acts on it |
| before a release (the release prep, started by you) | every lane, the full `e2e` and `e2e-all` | as long as it takes |

- **Per story (`/build`):** `build`, `lint`, `typecheck` as always; `test-story` instead of
  `test` — the tests the story's uncommitted changes affect (`npx vitest run --changed HEAD`);
  and `e2e-story` instead of `e2e` — a template filled with the files and test names the story
  mapped to e2e in `## Acceptance Tests` (`npx playwright test {files}`,
  `npm run ui:flow -- {test}`). A narrowed run that missed a named test does not count as green.
- **Per sprint (`/sprint`, after the last story, before `review.md`):** `build`, the full
  `test` and `e2e-core` — the flows of the profile's `core-journeys` — once, as one background
  run from the orchestrator. **The sprint tracks how long that takes; it does not act on it.**
  A small runner script writes every step into `progress.md` with its minutes, and the record
  in `sprint.md` says `inside budget` or `over budget` against `gate-budget` (default 10
  minutes). A slow gate still finishes — only a hang is stopped, at twice the budget — and
  nobody cuts tests on the spot or asks you to: `/roadmap check` turns a gate over its budget
  into an advice line, and `/solution-architect` has the test engineer say which tests cost
  the time and what to do about them. A red result gets **one** repair agent with a hard limit
  of one budget, enforced by the runner: the failing test files run again unchanged (green now
  is `flaky`, and a flaky flow goes into the profile's `e2e-quarantine` list), the rest is
  fixed from the sprint's diff and run once more. No bisect, no run on another commit, no
  suite, and no third run of a file. What is still red is a merge blocker in the review and a
  story draft for the next sprint. `e2e-core` missing or `none` means no flow runs at the
  sprint end. `e2e-cleanup` (optional) names the command that stops what a stopped e2e run
  leaves behind; the runner calls it before its first step and after a stopped one.
- **Last (`/sprint` phase 4, after the review commit):** `/release-check sprint` (see
  [Releasable](#releasable--release-check)) — the merge of the final commit into the release
  branch, every blocking PR and release step except the full flow suites, run once after a
  `/roadmap check`. Nothing is
  committed after a green run, because the review commit edits docs after the gate, and an
  unchecked last commit is how a green sprint turns into a red PR.
- **Before a release (the release prep, started by you):** `/release-prep` (tech-rules) runs
  every lane and every flow — the full `e2e` and `e2e-all` — on the merge result. That is the
  one run of every flow, and it has no budget.
- **Standalone `/build`:** the narrow gate, and one closing line naming the full suites that
  have not run yet. `/build <id> --full` runs them once at the end instead.

All the keys are optional. Missing or `none` for `test-story` / `e2e-story` means the full
`test` / `e2e` per story; for `e2e-core` it means a sprint end without flows; a missing
`gate-budget` is 10. The command lives in the profile
rather than in each `## Acceptance Tests` line because the line names the *target* (file, test)
and the invocation is the harness's — one template, not a hand-written command per story that
nobody checks.

## Design prototypes and cleaning up

A design prototype belongs to its story: put it in `docs/prototypes/<name>/` (static pages,
`index.html` first, nothing loaded from a network) and name it in the story's frontmatter,
`prototypes: <name>`. `/refine` reads it before it plans, and
[Scrum Control](../../apps/scrum-control/README.md) shows it on the story's page, to click
through. The folder is the profile's `prototypes-path`.

Finished work is never removed for you. A finished story's file, what a finished sprint left
beside its `sprint.md`, closed cards and the prototypes of finished stories can go whenever you
decide: the line in `done/INDEX.md`, the `sprint.md`, the newest closed card and the newest
finished sprint stay, so every count and every number goes on, and the full text remains in the
git history. `docs/requirements/README.md` in your project lists exactly what may go; Scrum
Control shows what the files weigh and moves the chosen history to the bin. Keep the stories of
a release that is not out yet: `/release-check` reads their change type.

## Migrating

**From plugin 1.x** (`/ai-scrum:refine` and friends came from the plugin): update the plugin and
run `/ai-scrum:setup`. It installs the same commands into `.claude/commands/` — where they are
called `/refine`, `/build`, `/sprint`, `/roadmap`, `/concept`, without the namespace. Commit
them. The plugin no longer registers those commands, so there is nothing to collide with once
every scope is on 2.x.

**From the original file-based version**, where the commands were hand-copied into
`.claude/commands/`: same paths, so setup treats your copies as modified, shows the diff and
asks per file whether to replace them. A deliberate local adaptation it finds is named
explicitly — that belongs in `.claude/ai-scrum.md` or `CLAUDE.md` now.

**From a profile without `## Release`:** run `/ai-scrum:setup`. It detects the release branch,
the plan and dry-run scripts, the changelog style and whether your release reads
Conventional-Commit types, and offers each key — nothing is filled in silently. A
`release-verify: none` is asked about again, with `auto` recommended: `none` no longer produces
`releasable: yes`, only `UNVERIFIED`. Stories finished before `Change type:` existed are left out
of the bump check, and the report says how many.

Existing story files keep their language and their headings — the commands treat the older
German section names (`## Anforderung`, `## Akzeptanzkriterien`, `## Offene Fragen`,
`## Modell-Hinweise`, `## Testplan (manuelle Abnahme)`, `## Entscheidungen (Sprint)`) as
equivalent to the English ones. Generated artifacts follow `doc-language` in the profile.

## Contributing / local testing

See the [repository README](../../README.md).

# Release readiness — "releasable: yes", then the PR goes red

*Living problem record, opened 2026-10-30. Not shipped by any plugin. Add to it every time a PR
or a release of a project that runs ai-scrum goes red, or a fix commit is needed between a
sprint's end and its release (§8).*

**Status:** open — C1–C6, C8, C9 shipped since ai-scrum 4.10.0 (`/release-check`); C10–C13 shipped in
tech-rules 2.7.0 and built into T-T-Agent-Kingdom (`0cc93eb`); C16–C18 built into tech-rules and
ai-scrum (under `## Unreleased`, not yet released); C19 rejected ·
**Incidents:** 15 (I1–I15) · **Last:** I15, 2026-12-14, T-T-Agent-Kingdom (deploy red on the armed margin guard: all
tests green, 2 over 20 s under load, 2.4 s / 4.6 s alone; I14: CRLF working copy, then 3 @deploy flows timed out under load) ·
**Next:** release tech-rules and ai-scrum, then `/tech-rules:setup` in the four Electron projects
and `/ai-scrum:setup` in the ai-scrum projects (§6), then count green cycles (§1); for I10:
`/tech-rules:setup` and `/test-review all` in T-T-Agent-Kingdom (§6)

## 1. The problem

ai-scrum 4.8.0 promises that a sprint ends releasable: the first line of the final report is
`releasable: yes | NO`, and `yes` is read as "open the PR, it goes green, merge, it releases".
In practice the PR or the release is red more often than not, and every time on a different
gate. So each fix feels like progress, and the next release fails anyway.

The question this record answers over time: **which mechanisms make "green at the end of the
sprint" differ from "green on GitHub", and which of them are closed?** Since I10 it has a second
form, for a project with no CI at all: green in the sprint gate, red in the release script twenty
minutes later, on the same machine (M8–M11). Since I11 a third: every local check green or
honestly `UNVERIFIED`, and the release job itself red four times on the runner — on traps three
sibling projects had already solved (M12, M13).

**Solved when** five consecutive sprint → PR → release cycles, in projects with an automatic
release workflow, are green on the PR's first run and release without a fix commit in between,
and every `releasable: yes` in that window was right. From ai-scrum 4.10.0 the count comes from
each project's `/release-check` record line (`record: <n> green cycles in a row · <m> missed`,
printed at every sprint start, C9) — read it there instead of reconstructing it.

## 2. Incident log

Oldest first; append new rows at the bottom. Mechanisms: §3.

| # | Date | Where | What went red | Sprint verdict before | Mech. | Resolved by |
| --- | --- | --- | --- | --- | --- | --- |
| I1 | 08-19 … 10-29 | this repo | Notes outside `## Unreleased`, caught by the pre-push `check-notes.ps1`, moved by hand 5×: `31d4268`, `5e7c655`, `95278e5` ("after auto-merge misplaced Unreleased notes"), `d2c5169` (into released tech-rules 2.0.1), `0d9dafd` | — | M4 | hand repairs |
| I2 | 09-08 | claude-control PR #4 ([validate](https://github.com/Hantsch/claude-control/actions/runs/34211781445), [release](https://github.com/Hantsch/claude-control/actions/runs/34212095191)) | Check release notes; merged 2.5 min after the red run, then the release's own notes check | none (hand commit "updated readme") | M5, M2, M6 | `7cfec42` notes → PR #5 → 1.1.1 (09-22) |
| I3 | 09-26 | q2-launcher, two PR runs | Green locally, red on GitHub: the PR ran on the merge with main, which held the `release: x.y.z` commit ("tag vX already exists"), plus steps no local check ran | — | M1, M2 | q2-launcher `scripts/verify-release.mjs` (its header is the source) |
| I4 | 09-30 | q2-launcher | Tests green locally, red on the runner, whose TEMP is an 8.3 short path | — | M3 | `runnerEnv()` in the same script |
| I5 | 10-27 | q2-launcher, between the S35 review `c419397f` and PR #22 | Fix commit `6b7318e` "Release gate fixes: prettier format, packaged-app ui:verify skips dev-only screens, ping accuracy test tolerates scheduler outliers" | ? | M2, M3 (from the subject only) | `6b7318e` |
| I6 | 10-29 | q2-launcher PR, head `fca1c8e` ([ci](https://github.com/Hantsch/q2-launcher/actions/runs/40878523867)) | `tech-debt.test.mjs`: roadmap follow-up list 11 > 10 lines — a sprint doc edit broke a test | ? | M7 | `36d107f`; same shape as the case cited in ai-scrum 4.8.0 phase 4 |
| I7 | 10-29 | q2-launcher PR #24 → [release](https://github.com/Hantsch/q2-launcher/actions/runs/40886812877) | Release step "Package the unpacked Windows app" | ? | not classified (the log needs a token) | `52d7ea9` "release fix" |
| I8 | 10-30 | claude-control PR #6, head `5778747` ([validate](https://github.com/Hantsch/claude-control/actions/runs/41051446781), [release](https://github.com/Hantsch/claude-control/actions/runs/41051628005)) | Test, N5: `expected 2061 to be less than 2000`; merged 40 s after the red run, release red the same way (2053 ms) | S06: `releasable: yes · a21373f · build + full test + typecheck` | M3, M2, M6 | S07/023 moved the budgets to the perf lane; S06 still unreleased on main |
| I9 | 10-30 | claude-control PR dev→main, head `e70e7af` ([validate](https://github.com/Hantsch/claude-control/actions/runs/41064355449)) | Check release notes: "'## Unreleased' in CHANGELOG.md is empty … would release 1.1.2 (patch), but the notes are not ready" | S07: `releasable: yes · e70e7af · npm run build && npm run typecheck && npm test` | M1, M2, M4, M5 | `3499fed` merged origin/main into dev, `612487d` moved the notes; PR #7 [green](https://github.com/Hantsch/claude-control/actions/runs/41069375210) → [release](https://github.com/Hantsch/claude-control/actions/runs/41070172479) v1.1.2 — a **patch** for S06's features (M5) |
| I10 | 11-14 | T-T-Agent-Kingdom, `npm run deploy` on the dev PC (no CI, no PR), head `3afb763` | Deploy step "Tests (npm test)", exit 1: `chat.test.ts:428` `vi.waitFor(() => expect(started).toEqual(["claude", "codex"]))` - "Compared values have no visual difference" (the value arrived after the wait's 1 s default) - plus an unhandled `fetch failed` from the requests left open at teardown. 1 of 3,913 tests, 238 s | S34: `npm test` 7 red → 2 fixed, 2 pre-existing, 3 "flaky under load", "no blocker"; then two fix commits that afternoon, `4b9e8aa` and `3afb763` "Tests green under full load", 8 min before the red deploy | M8, M9, M10, M11; M3 (gate on Node 25, deploy on Node 22) | wait budget and full-run lock in the project (`0cc93eb`), tech-rules `test-gates` / `test-review` / `solution-architect` (unreleased); the deploy itself re-ran on the green note |
| I11 | 11-19 | wow-market-guide, PRs #1–#4 dev→main, release lane `deploy.yml` › job `package` on `windows-latest` (private repository: the runs cannot be read without a token; taken from the session transcripts and the fix commits) | Four red runs, one cause each: (1) `release-package.mjs --print-version` ran before the job's `npm ci` — its import of `marked` failed; (2) electron-builder, "Implicit publishing triggered by CI detection" — `CI=true` plus the job's `GH_TOKEN`; (3) the packaged-app icon test — `app.getFileIcon` returned the generic icon; (4) `node_modules/electron/dist/electron.exe` missing — Electron downloads its binary on first use. `package` needs `deploy`, so each run redeployed the server first | S32: `/release-check` `UNVERIFIED` (the `deploy.yml` steps: self-hosted runner, repository variables, `gh`; `release-dry-run: none`), then `/release-prep` "GO with warnings", 16 of 16 steps green | M12, M13; M2, M3 | `9f5242ea`, `29e627a6`, `1e627436`, `e3846818`, one per merge; PR #5 green → v0.1.0 |
| I12 | 11-22 | T-T-Agent-Kingdom, `npm run deploy` on the dev PC (through `deploy-nas.ps1`), twice; release `ce296f4c` (v0.9.0) | Deploy step 16/18 "sudo-Passwort": `kein Passwort eingegeben` - the hidden prompt, asked after the gate and the build, read an empty Enter at once. Run 1 had already made the release commit, so run 2 found the green note one commit behind (`CHANGELOG.md`, `package.json`, `package-lock.json` changed) and ran the whole `npm test` again before stopping at the same prompt | S52: regression gate green on `660b3eed`, note covered HEAD for run 1 | M14 | project fix (§4), uncommitted at the time of writing; run 3 released, on the green note |
| I13 | 12-08 | T-T-Agent-Kingdom, pr lane run by hand on `dev` after merging `fix/phone-sheet-taps` (`1762d13f`: a kit CSS line + its test, the engine pin, a script, three story files), right after release `952208a9` (v0.16.0, S75) | `npm test`: 5 of 7,466 red, all in the serial lane: `bundle.test.ts` (the production bundle boots with plain node), `tests/e2e/harness/leftovers.test.ts` (both leftover-guard tests), `safety/guard-probe.test.ts` (the research hook refuses reads into an agent folder; a guard without the real-path rule fails the probe). Messages not kept (output filtered to the FAIL lines). The three files alone right after: 10 of 10 green. Before that, the same session's `npm run lint` showed 4,397 errors from a git worktree under `.claude/worktrees/` (ESLint walked it) | none (no sprint; S75's own gate was green) | M8; M10 not ruled out (unknown whether the v0.16.0 deploy or another run was still busy) | open: no rerun of the full `npm test`; the merge commit stands on lint, typecheck and build green plus the three files green alone |
| I14 | 12-08 | T-T-Agent-Kingdom, `npm run deploy` on the dev PC, head `86eaff42` (dev after S76), two runs | Run 1, step "Tests (npm test)": `tests/tools/line-endings.test.ts:44` `workingCrOffenders` → `["tests/e2e/day-briefing-chat.spec.ts"]` - index LF, working copy CRLF (the file came with S76's gate fix `dc883a15`; `git status` clean because `core.autocrlf=true` hid it); fixed by `npm run lf`, no commit. Run 2, step "Kernabläufe (npm run test:core:deploy)": 3 of 5 red in 2.7 min - `board.spec.ts:237` (card not on the Queen's board within 10 s), `familiar-privacy.spec.ts:15` (60 s test timeout on the canvas click), `hofmeister-chat.spec.ts:21` (no answer row within 10 s). The same lane rerun by hand right after, same build: 5 of 5 green in 36 s | S76: sprint gate green | run 1: a defect only in this working copy; run 2: M8 (the same flows 4.5× slower than alone) | run 1: `npm run lf`; run 2: none, deploy re-run |
| I15 | 12-14 | T-T-Agent-Kingdom, `npm run deploy` on the dev PC, head `ced0cca7` (dev after S97 and a fix commit, so no green note covered it) | Deploy step "Tests (npm test)", exit 1, with **all tests green** (1,154 files, 8,753 passed, 9 skipped, 369 s against the usual ~265 s): the armed margin guard (`tools/vitest-margin.mjs`, `MARGIN_FAILS = true`) listed `ws.test.ts` › "a personal task change is sent only to the owner's socket" 27,508 ms and `safety/research-mutant.test.ts` › "the suite catches a page reaching the craftsman outside a data block" 21,079 ms. Whole files were slow (`ws.test.ts` 63 s; "the other royal receives the carried position" 7.7 s). Both files alone right after: 2,372 ms and 4,588 ms. A second Claude Code session was open in the same VS Code during the run | S97: sprint gate green, then fix `ced0cca7` | M8; M10 not ruled out (unknown what the other session ran) | deploy re-run on an idle PC: green, v0.27.1 (the re-run ran all tests again: the failed margin step had skipped the green note). Project fix: in the deploy the armed margin guard only warns (`TT_MARGIN_WARN_ONLY`), the sprint gate still blocks; recorded as a deviation from `test-gates` in its CLAUDE.md |

All dates 2026. Window: claude-control's whole CI history (7 PRs to main, 3 red); q2-launcher
only from 2026-10-27 (the API's last 100 runs) plus what its script's header records;
wow-market-guide's first five release runs, all on 2026-11-19.

## 3. Mechanisms

**M1 — The check runs on the branch; GitHub runs on the merge.** A PR's checks run on
`merge(dev → main)`, the release on main after it. After every release main carries a bot commit
(version bump, `## Unreleased` promoted) that nothing brings back to dev: the profile marks main
"never merge", `/sprint` says merging is the user's job, and the user does not know it is due.
From then on dev is a different tree. Measured on I9: `check-notes.ps1` on dev says *"would
release 1.1.1 (patch) — notes are ready"* although v1.1.1 is tagged (dev still has
package.json 1.1.0 and the shipped 1.1.1 notes under `## Unreleased`); on the merge tree it
gives exactly the red of I9 (§7). Phase 4 anticipates "a base branch that has moved on", but only
a project's own `release-verify` can notice it — the `none` fallback never does.
*Status: open in ai-scrum; closed locally in q2-launcher; tech-rules `/release-prep` merges with
the release branch too, but claude-control does not install tech-rules and `/sprint` never calls it.*

**M2 — The check runs fewer steps than GitHub, and still says "yes".** With `release-verify:
none`, phase 4 runs build + test + typecheck on HEAD. claude-control's PR lane also runs
`check-notes.ps1` and `npm run package`; its release lane runs the plan and `ci-release.ps1`.
Both claude-control verdicts said in parentheses that they ran the stand-in, and printed
`releasable: yes` anyway. 3 of the 4 projects on ai-scrum ≥ 4.8.0 have `release-verify: none`.
*Status: open.*

**M3 — The check runs on the dev machine; GitHub on `windows-latest`.** Slower CPU (N5: 2061 and
2053 ms against a 2000 ms budget), TEMP as an 8.3 short path, `TZ`, `CI=true`.
*Status: partly closed — wall-clock asserts are out of ai-scrum's gates (`ecf384b`) and out of
claude-control's blocking suite (S07/023); the runner environment is emulated only in q2-launcher.*

**M4 — Release notes land outside `## Unreleased`.** `/build` step 9b, `/sprint` phase 3 step 4
and the profile template all say: append under `# Features` / `# Fixes` of the **current
version section**. That is the `version.md` style (GC-APP, tnt_dnd: `# 1.22.2` / `# Fixes`). In a
Keep-a-Changelog file whose `## Unreleased` a release script promotes (claude-control,
q2-launcher, this repo) it is wrong — and on a dev that lacks the release commit (M1) "current"
is the version already shipped: S06's six stories (016, 017, 018, 020, 021, 022) wrote into
`## 1.1.0` and left `## Unreleased` empty. Since PR #6 that is on main too: its `## 1.1.0` lists
six features 1.1.0 never had. Contributing: git's three-way merge files notes wherever the hunk
fits (`95278e5`), and this repo's `scripts/release.ps1` keeps the
`<!-- Add your changes here … -->` placeholder in every promoted section — 18 released sections
across the four plugin changelogs now invite an entry. (claude-control's copy of the script
already strips it — a fix that never travelled back.) *Status: open.*

**M5 — The bump comes from commit subjects ai-scrum does not write.** `plan-release.ps1`
derives the level from Conventional-Commit types; `/sprint` commits `NNN: …` and `SNN: …`, which
count as plain → patch. A test-and-docs-only sprint (S07) therefore "releases" and demands notes,
and a feature sprint (S06) ships as 1.1.2 instead of 1.2.0. Neither is visible from the sprint.
*Status: open.*

**M6 — A red PR can be merged.** claude-control's main has no protection and no required check
(GitHub API: `protected: false`). PR #4 was merged 2.5 min after its red run, PR #6 40 s after;
both releases then failed on main, which now holds S06 unreleased (no v1.1.2) with misfiled
notes. `CLAUDE.md`'s lane table says the PR lane blocks the merge — nothing enforces it.
*Status: open; a GitHub setting, the user's call.*

**M7 — The verified commit is not the final one.** The gate ran before the review commit, whose
roadmap edit then broke a test (I6). *Status: closed by ai-scrum 4.8.0 phase 4 (runs last,
commits nothing after a green run). Necessary, not sufficient: I8 and I9 came after it.*

**M8 — The verdict depends on what else the machine is doing.** M3 with the dev machine as its
own slow runner. T-T-Agent-Kingdom, 2026-11-14: three full runs red on three different sets of
tests (6 tests in 4 files, 4 in 4, then I10's 1). In a full run about 200 of 3,900 tests take over
5 s, 25–34 over 20 s and 5–14 over 40 s of a 60 s timeout; `chat.test.ts` takes 102 s alone and
237 s inside the full run; 80 % of the test time is in tests that start a real server (78 files) or
a child process (18). The same suite took 238 s, 438 s and 533 s that day. A verification run after
the fixes - alone under the lock, Node 22 - still lost one process-starting test
(`line-endings.test.ts`, four child processes, timed out at 60 s) while a game and seven other
agent sessions held the CPU at 100 %. *Status: partly closed - the doubled load (C11) and the 1 s
waits (C10); the thin margins and the groups by cost are open (C12, the project's story 247).*

**M9 — A default is a budget nobody wrote.** `vi.waitFor` gives up after 1 s; the step I10 waited
for takes 0.03–0.57 s on the idle PC. tech-rules `test-gates` (2.4.0, rule 2 and the Vitest note)
already said "async waits 10 s" and "wrap it once in the setup file" - the project had 90 raw calls
in 17 files, one with a timeout, and its own hygiene guard test did not look for them: the skill
"gates nothing" and setup installed no enforcement. M6's shape (a rule in a table nothing
enforces), one level down. *Status: closed in the project (setup file + a counted guard test);
tech-rules offers the file (C10, unreleased).*

**M10 — Two runs of the gate at once.** The agent session that fixed the tests started `npm test`
in the background at 14:50 (green at 14:59:53 after 533 s). The user started the deploy at 14:57;
it found no green note for the commit yet and ran its own `npm test` beside the first. Nothing
serialised the two, and the note that would have let the deploy skip the suite came 2.5 min too
late. *Status: closed in the project (C11); a rule only in tech-rules; ai-scrum unchanged (C14).*

**M11 — The specialist exists and nobody sends it.** `/test-review` (the test engineer) has
shipped since tech-rules 2.4.0 and never ran in this project (no report). The solution review of
the same morning saw "the full suite is not green on the dev PC" and cut a story to make it green -
without naming the cause, and commissioning only timings. So the afternoon's two fix commits
repaired the tests that were red in that run (§4's pattern, inside one day). *Status: closed in
tech-rules (C13, unreleased); not yet run on a real review.*

**M12 — The release job's first run is the release.** `package` existed only in the workflow a
push to main triggers, behind `if: github.ref == 'refs/heads/main'`, with no dry run: no runner
had executed it before the merge. Every local check ran its *commands*, never the *job*:
`/release-check` installs once for all lanes before anything else, removes every token and classed
the job's steps as `not local`; `/release-prep` splits wrapper commands and orders them fastest
first. So four differences surfaced one per merge (I11): the order inside the job (a clean runner
has no `node_modules`), the token (`CI` plus `GH_TOKEN`), the runner's desktop (no icon cache), the
machine's history (a binary only a used machine has). M2 and M3 one level up — not a missing step
and not a slower CPU, the job as a unit. The verdicts were honest about it (`UNVERIFIED`; "not
run: `deploy.yml`") and had no consequence: asked that evening whether anything still stood in the
way, the session answered that nothing was left in the code.
*Status: open by decision — running the release job on a runner before the merge was rejected on
2026-11-19 (C19, §6). The verdict now says it on its first line (C18); the cause is M13.*

**M13 — A release job that works exists next door, and nobody opens it.** M11's shape for
pipelines, and §4's "fixes travel in neither direction" across repositories. Three sibling
projects build and release an Electron app on GitHub. All three already carried the answer to
I11's second failure (`--publish never` in q2-launcher and scrum-control, each with a comment
naming the trap; `publish: null` in claude-control), and q2-launcher's `setup-node-electron`
action the answers to the first and the fourth (`npm ci` as the first step of every job;
"electron has no postinstall" in its comment). None of the three repositories was opened in any
session from the story (11-16) to the fifth merge — not even after the user said, in round three,
that this was not the first Electron app released on GitHub. The same sprint holds the control:
the server deployment's story named tnt_dnd as its reference ("like Turteltales" in its title) and
its job was green on the first run; the installer story named none. tech-rules itself knew the
publish trap — as a condition of `/release-prep`'s own run (tokens removed, `--publish never`
added), which hides it, instead of as a rule for the project's build.
*Status: closed by C16 and C17 (unreleased); not yet proven on a real release.*

**M14 — The release script asks a person something after minutes of unattended work, and its own
steps void its proofs.** No test involved (I12). The question came after the gate and the build,
when the user had long left the keyboard; anything typed during the run waited in the console's
input buffer and answered it, and an empty answer stopped a finished build. A failed run is then
retried, but the release commit the script itself made in that run moved HEAD past the green note,
so the retry repeated the whole suite. Two rules: every question comes before the first long step,
and a commit the release script makes from its own data (version, changelog) carries the green
note over.
*Status: fixed in T-T-Agent-Kingdom (§4); as a rule proposed as C20.*

## 4. Why the fixes so far did not stick

Each fix closed the mechanism of the latest incident, in the project where it happened.

| Date | Fix | Closes | Reaches |
| --- | --- | --- | --- |
| 08-19 … 10-29 | notes moved into `## Unreleased` by hand, 5× | one instance of M4 each | this repo |
| ~09-26 | q2-launcher `verify-release.mjs`: merge tree, every blocking CI step, runner env, drift test | M1, M2, M3 | q2-launcher only |
| 10-27 | ai-scrum `ecf384b`: wall-clock asserts out of the gates | M3 (timing) | ai-scrum projects, from their next refine |
| 10-27 | tech-rules `/release-prep`: clean worktree, merge with the release branch, CI conditions, GO/NO-GO | M1, M2, M3 — when someone runs it | projects with tech-rules — not claude-control; `/sprint` does not call it |
| 10-29 | ai-scrum 4.8.0: phase 4 + `release-verify` key | M7; M1–M3 only with a real key | 1 of 4 projects on ≥ 4.8.0 has one |
| 10-30 | claude-control S07: N4/N5 to the perf lane, release lane tests only a due release, lanes in `CLAUDE.md` | M3 for N4/N5 | claude-control |
| 10-30 | ai-scrum `/release-check` + `/sprint` phase 0/4 + `changelog-style` + `Change type:` + `commit-style` (unreleased) | M1, M2, M4, M5 in ai-scrum; M3 partly (CI env, short TEMP — not runner speed) | every ai-scrum project, from its next `/ai-scrum:setup`, with no tech-rules |
| 11-14 | T-T-Agent-Kingdom `4b9e8aa`, `3afb763`: a green note so the deploy skips a proven commit; fewer processes in three safety tests; three more tests repaired | one instance of M8 each - the tests red in that run | that project; red on another test 8 min later (I10) |
| 11-14 | T-T-Agent-Kingdom `0cc93eb`: a 10 s wait budget in a Vitest setup file with a counted guard test; a machine-wide heartbeat lock around every full run; the deploy waits for a running full run, then reads the green note | M9, M10; M8 only for the doubled load | that project |
| 11-14 | tech-rules (unreleased): `test-gates` "Load" section, the runner's wait defaults in rule 2, the enforcement list; one-time file `vitest-waits.ts`; `test-review` load sweeps, margins and "causes, not casualties"; `solution-architect` gate health → test engineer → commission | M9 (the first enforcement setup offers), M11; M8 and M10 as rules | projects with tech-rules, from their next `/tech-rules:setup` |
| 11-19 | wow-market-guide `9f5242ea`, `29e627a6`, `1e627436`, `e3846818`: the install moved above the script, `publish: null`, the icon read from the exe's resources, `electron.exe` resolved through `require('electron')`; guard tests for the first two | one instance of M12 each - the difference that run showed | that project; a fifth Electron app would start from zero again |
| 11-19 | tech-rules (unreleased): skill `electron-release` (reference first, the setup action as a one-time file, one publisher, the trap table from all four apps); `/release-prep`: a never-run release job is `NO-GO`, step order and a missing publish flag are findings. ai-scrum (unreleased): `/refine` writes `Reference:` and the differences for pipeline deliverables, `/build` hands it on and reviews it; `/release-check` F3c | M13; M12 as far as the verdict goes | Electron projects with tech-rules and every ai-scrum project, from their next setup |
| 11-22 | T-T-Agent-Kingdom `tools/deploy/deploy.mjs`: the sudo password asked right after the NAS version check, before the gate; the hidden prompt ignores an Enter with nothing typed; after its own release commit the deploy moves the green note to it when the tests proved the commit before (`markGreen` in `tools/test-green.mjs`) | M14 | that project |

The pattern (before the last row of 10-30): the answer to M1–M3 exists three times — q2-launcher's script, tech-rules'
`/release-prep`, ai-scrum's phase-4 hook — none wired to the others, and the one that runs by
default (phase 4 with `none`) is the weakest and the only one that says "yes". M4 and M5 were
never named, so each recurrence looked new. Fixes also travel in neither direction (the
placeholder strip in M4). Hence this record: classify a new incident against M1–M11 first, fix
second. I10 repeated the pattern in one afternoon: the rule existed (M9), the specialist existed
(M11), and each fix repaired the tests of the last red run. I11 is the pattern across
repositories: the answer existed three times, in three sibling projects, and the fourth pipeline
was written without reading one of them.

## 5. Countermeasures

| # | Countermeasure | Closes | Where | Status |
| --- | --- | --- | --- | --- |
| C1 | With `release-verify: none`, phase 4 reports `releasable: UNVERIFIED — ran <steps> on HEAD; the PR runs <steps> on the merge with <branch>` instead of `yes` | M2 (the false yes) | ai-scrum `sprint.md` | done (unreleased) — `release-verify: none` yields `UNVERIFIED`; the new default is `auto`. I11: the verdict was `UNVERIFIED` and nobody acted on it (M12, C18) |
| C2 | Sprint start and phase 4 refuse when `origin/<release branch>` has non-merge commits the work branch lacks: `NO — main has the release commit <sha> · merge origin/main into <branch-base>`. At sprint start this runs before any story writes notes. Needs the release branch as a fact (new profile key, or the release workflow's `on.push.branches`) | M1, M4 (stale "current") | ai-scrum `sprint.md` phases 1 + 4, profile, setup | done (unreleased), as automation: phase 0 and phase 4 run `/release-check` part B and **merge** `origin/<release-branch>` into the work branch when conflict-free (a conflict stops the sprint); `/release-check` alone reports `NO — missing release-branch commits`. New key `release-branch` |
| C3 | Changelog shape as a profile fact (`changelog-style: unreleased \| version-section`; setup detects a `## Unreleased` heading). `/build` 9b and the `/sprint` sweep follow it, and the sweep fails when the sprint's changelog diff touches anything but the Unreleased block | M4 | ai-scrum `build.md`, `sprint.md`, profile template, setup | done (unreleased) — the reference for "published" is a section's text **at its tag** (on the release branch without one): a branch that *restores* a damaged section is fine, damage already on the release branch is a warning, damage by the branch is NO |
| C4 | A real release check by default: the merge tree, every blocking PR and release step, CI conditions (the method of `/release-prep` and q2-launcher's script), so `none` stops being the default | M1, M2, M3 | ai-scrum, without tech-rules (decided 2026-10-30) | done (unreleased): `/release-check` — merge in a `clone --shared` (not a worktree: shared refs), clean install, step list derived from the merged tree's workflows on every run, publish steps replaced by `release-plan` + `release-dry-run`, `not local` named, one background run. `release-verify: auto` is the default. **Did not prevent I11:** one install for all lanes, no tokens, and the release job's steps classed `not local` — its commands ran, the job never did (M12) |
| C5 | Commit subjects carry the bump, opt-in (`commit-style: conventional`): story commits typed from the story (`feat(022): …`, `fix(…)`, `test(023): …`), bookkeeping `docs(S07): …` | M5 | ai-scrum `sprint.md`, `build.md`, profile | done (unreleased) — `Change type:` in every story's Done section drives the bump check; `commit-style: conventional` types the subjects; setup recommends it where the release reads commit types |
| C6 | Setup recommends a required status check on the release branch (the PR lane's job) — a proposal, the plugin never changes repository settings | M6 | ai-scrum or tech-rules setup | done (unreleased) — ai-scrum setup checks protection via `gh api` and recommends a required status check; never changes it |
| C7 | This repo's `release.ps1` replaces heading *and* body on promotion (as claude-control's does), and the 18 stray placeholders go | M4 (here) | `scripts/release.ps1` | proposed — not part of this change (`scripts/`, this repo only) |
| C8 | The plan's completeness is checked by a script, not trusted to the agent: every `run:` line of every push/pull_request workflow must be named in `plan.md` by `file:line`; a missing one is re-planned once, then `UNVERIFIED` (F3b). Tested on claude-control: a plan without `validate.yml:42` (check-notes — I9's step) is caught | an agent's plan silently dropping a step (M2 again, one level up) | ai-scrum `release-check.md` | done (unreleased); GitHub Actions only — other CI is warning W5 |
| C9 | Every verdict leaves a record in `.git/ai-scrum/release-checks.jsonl`; the next run (every sprint start) finds where that tree went on the release branch, reads the PR and release runs from the GitHub API and reports `green cycle` / **`missed`** (yes → red, with an incident row for §2) / `not confirmed` (NO → green) / `superseded`. Tested against PR #7: the dev run's NO on `612487d` resolves to merge `154ddee`, validate and release green → `not confirmed` | a wrong verdict going unnoticed; the §1 count done by hand | ai-scrum `release-check.md` B7, `sprint.md` phase 0 | done (unreleased) |
| C10 | The wait budget ships as a file, not a sentence: a Vitest setup file that puts `vi.waitFor` / `vi.waitUntil` on 10 s, plus a guard test that needs more tries than the 1 s default allows (counted, not timed) | M9 | tech-rules setup (one-time file `vitest-waits.ts`), `test-gates` Enforcement | done (unreleased) - Vitest only; Testing Library, Playwright and .NET stay prose. In T-T-Agent-Kingdom done by hand |
| C11 | One full run per machine: a lock file in the temp folder that its holder touches every 5 s (stale after 60 s - no process ids), taken by the lane's command; the release waits for it, then reads the green note | M10, M8 (the doubled load) | the project's test launcher and deploy; `test-gates` "Load" as the rule | done in T-T-Agent-Kingdom (`0cc93eb`); tech-rules ships the rule, not a lock |
| C12 | Margin is a finding while the test is green: every test over a third of the timeout in a full run, the alone / full-run ratio of the slowest file, tests grouped by what they cost to start (in-process, server, child process) | M8 | `test-gates` "Load", `test-review` Phase 1 and the report's "Load and margins" | rule and review done (unreleased); in T-T-Agent-Kingdom open as story 247 - 25 tests over 20 s in the last run |
| C13 | The architect checks gate health and sends the test engineer; the first story repairs the cause with a guard, tighter gates wait behind it, `/test-review all` is commissioned in the report | M11, and §4's "each fix closed the latest incident" | tech-rules `solution-architect`, `test-review` short form | done (unreleased); untested on a real review |
| C14 | An agent's gate run and the user's release share one machine: `/sprint`, `/build` and `/release-check` say when a full run is going in the background and never start a second | M10 | ai-scrum `sprint.md`, `build.md`, `release-check.md` | proposed - not part of this change |
| C15 | The test command refuses another runtime major than the version file instead of warning | M3 (runtime) | the project's launcher; `test-gates` "Load", last bullet | proposed - T-T-Agent-Kingdom story 247 (its open question) |
| C16 | Electron release rules ship as a skill and a file: `electron-release` — start from a release job that works and write down every difference; every job starts with the checkout and the setup action (one-time file `setup-node-electron.yml`); publishing has one owner; a trap table collected from q2-launcher, claude-control, scrum-control and wow-market-guide; a new red run becomes a new row in the plugin, not only a fix in the project | M13; the four causes of I11 | tech-rules `templates/skills/electron/electron-release`, `templates/oneshot/setup-node-electron.yml`, setup | done (unreleased) - with its defaults the action is q2-launcher's; its `directory` and `node-version-file` inputs are new and have not run on a runner |
| C17 | A pipeline deliverable names its reference: `/refine` writes `Reference: <path>` and every difference for a CI, release, packaging or deployment deliverable (this repository, a named project, the projects next to it, the release rules' skeleton); none found → an open question to the user; `/build` hands it to the implementing agent, and the review reports unexplained differences | M13 | ai-scrum `refine.md`, `build.md` | done (unreleased) |
| C18 | The verdict says what a local run cannot show, with no extra run: `/release-check` F3c reads from the workflow files a release job that is not on the release branch yet (`NO`, first line - its first run is the release), a step above its job's install (`NO`), a changed release workflow (W6), a token on a building step (W7); `/release-prep` the same as `NO-GO` and findings | M12 - the verdict, and two of I11's four causes (order, token) before the run; not the first run itself | ai-scrum `release-check.md`, `sprint.md`; tech-rules `release-prep` | done (unreleased) |
| C19 | Run the release job on a runner before the merge: as a job without publishing on every PR into the release branch, or dispatched and read by the agent through `gh` | M12 | - | **rejected by the user, 2026-11-19** (§6) |
| C20 | `test-gates` "Without CI": a commit the release script makes from its own data (version bump, changelog promotion) carries the green note over; and a rule for release scripts run by a person: every question before the first long step | M14 | tech-rules `test-gates` | proposed - not part of this change |
| C21 | The sprint-end check runs in `sprint` scope: the full flow suites (`e2e`, `e2e-all`) are left to the release prep (`/release-prep`, tech-rules; `/release-check` without an argument is unchanged). The sprint's own gate runs `build`, `test` and `e2e-core`, tracks its minutes against `gate-budget` and never acts on them: a gate over its budget becomes `/roadmap check` advice, and `/solution-architect` - which now evaluates every sprint since its last review - brings in the test engineer. `/sprint` starts that review itself, unattended (`/solution-architect auto`, `architect-auto` in the profile), when the check newly asks for one. The verdict line says `· flows left to the release prep: <n>`, the record carries `"scope":"sprint"`, and a red PR on one of them is `missed — outside the sprint scope`, without an incident row. This weakens "never `yes` from a subset" for exactly those steps, on purpose | not a release-readiness mechanism: sprint ends of over an hour (T-T-Agent-Kingdom S77: 16 min full flows, 48 min repair). **Decided by the user, 2026-12-09** | ai-scrum `release-check.md`, `sprint.md` phases 2b + 4, `roadmap.md`, profile (`e2e-core`, `gate-budget`); tech-rules `solution-architect`, `test-review` | done (unreleased) - the `outside the sprint scope` lines of B7 are what the decision costs; watch them |

## 6. Open

**I9 — unblocking claude-control's PR**
1. Done, `3499fed`: `origin/main` merged into `dev` — brings `chore(release): 1.1.1` (`b492451`).
2. Done, `612487d`: S06's six bullets moved from `## 1.1.0` to `## Unreleased`; 1.1.0 and 1.0.0
   are byte-identical to what v1.1.0 shipped again.
3. Done, 2026-10-30: both lanes on the simulated PR merge, in a throwaway worktree with
   `npm ci`, `CI=true`, `TZ=UTC`, no tokens — PR lane: typecheck, test (587/587),
   check-notes ("would release 1.1.2 (patch) — notes are ready"), package; release lane:
   `ci-release.ps1 -DryRun` (plan, tests, promote, EXE + sums, dry-run commit/tag/push/release).
   Differences from the runner: Node 25 instead of 22, Windows PowerShell 5.1 instead of pwsh 7.
4. Done: `dev` pushed, PR #7 green, merged (`154ddee`), released as v1.1.2 (`2c4b390`).
5. Not done: the bump — S06's features shipped as a patch (M5). From now on caught before the PR
   by `/release-check` B6 (`Change type:`) and avoided by `commit-style: conventional`.
6. **User:** required check on main (C6).
7. main again carries a release commit dev lacks (`2c4b390 chore(release): 1.1.2`): the next
   sprint's phase 0 merges it — the first live test of C2.

**I10 — T-T-Agent-Kingdom**
1. Done, `0cc93eb`: C10 and C11 in the project (`tests/setup/waits.ts`, `tools/test-lock.mjs`,
   `tools/test-full.mjs` as `npm test`, the deploy's wait). Their own tests, typecheck and lint are
   green; the guard was shown to fail with the wrapper switched off (14 tries in 1 s).
2. **Not proven:** a green full run. The verification run (Node 22, alone under the lock) was
   3,918 of 3,919 in 438 s, with the CPU at 100 % from other programs - the one red is M8, not the
   change (`line-endings.test.ts` passes alone).
3. Open: the next deploy runs the suite once more - the green note covers `3afb763`, not
   `0cc93eb` - and can meet item 2's timeout while the PC is that busy.
4. Open: story 247 with C12 and C15 - process-starting tests serial, the 25 tests over 20 s,
   refuse Node 25.
5. Open: release tech-rules, `/tech-rules:setup` in the project, then `/test-review all` - its
   first run there.
6. Not explained: the same server start takes 70–120 ms under plain Node and 270–1,780 ms inside a
   Vitest worker on the idle PC.

**I11 — wow-market-guide**
1. Done: v0.1.0 released on the fifth merge (PR #5); the four fixes are on `main`.
2. Open: release tech-rules and ai-scrum (C16–C18), then `/tech-rules:setup` in q2-launcher,
   claude-control, scrum-control and wow-market-guide, and `/ai-scrum:setup` in the ai-scrum
   projects.
3. Open: the next new or changed release job is the test of C16 and C17 - did its story carry a
   `Reference:`, and was its first run on the runner green.
4. Not done, on purpose: wow-market-guide's `deploy.yml` keeps its own setup steps. Moving a
   release job that has just gone green onto the new action would be an unproven change of its own.

**Acceptance of `/release-check` (2026-10-30)** — throwaway clones of claude-control, an origin
mirror with `main = 0f1bdb8` (the base of both PRs), the profile as setup would write it
(`release-plan: pwsh -File scripts/plan-release.ps1`, `release-dry-run: … ci-release.ps1 -DryRun`,
`changelog-style: unreleased`). The plan (F3) was derived by a fresh agent from the document
alone: PR lane = validate.yml (npm ci, typecheck, test, check-notes, package), release lane =
release.yml (plan, dry run); perf.yml in neither lane; nothing `not local`.
- **I9 replay, dev = `e70e7af`:** `releasable: NO — missing release-branch commits: b492451
  chore(release): 1.1.1 [skip ci] · merge origin/main into dev`; also NO — notes: `## Unreleased`
  empty in the merge state; also NO — Check release notes (PR, GitHub's exact message: "would
  release 1.1.2 (patch), but the notes are not ready"); also NO — release dry run ("RELEASE
  BLOCKED: '## Unreleased' … is empty"); also NO — Test: `pipeline.test.ts` › cold-start tree
  (N5 premise) timed out, green alone in 1 s (flaky). W4: `## 1.1.0` on origin/main differs from
  v1.1.0 (the six misfiled bullets). Matches GitHub's red run 41064355449.
- **dev = `612487d` (pushed as PR #7):** steps 1–6 green — npm ci, typecheck, test 587/587,
  check-notes ("notes are ready"), package, plan (1.1.2, patch). Step 7, the release dry run:
  `ciRelease.test.ts` › "a tag whose release creation failed is published by re-running the job"
  timed out (18.2 s > 15 s) inside the release's own `npm test`, green alone in 9.6 s (flaky) →
  `releasable: NO — Release dry run: flaky timeout · give the test headroom or make it
  deterministic`. GitHub's PR and release runs were green this time. **Not the `yes` the
  acceptance asked for** — deliberately: a blocking step that went red once is not proven green,
  and I8 was exactly such a test going red on the runner. Warnings: Node 25 here vs 22 pinned,
  pwsh → Windows PowerShell 5.1; bump check skipped (12 stories without `Change type:`).
- Open risk (M3): claude-control has at least two load-sensitive tests in blocking steps
  (`ciRelease.test.ts` 15 s timeout, `pipeline.test.ts` N5 premise). A sprint's phase 4 hands
  them to its fix step; until then `/release-check` reports NO whenever one of them trips.

**Decisions that shape the countermeasures**
- C4, **decided 2026-10-30:** ai-scrum guarantees that a sprint ends releasable — phase 4 proves
  that the PR and the release will pass — on its own, without tech-rules. tech-rules stays
  guidelines for *how* things are built.
- C2, **decided 2026-10-30:** automation in ai-scrum — `/sprint` merges `origin/<release-branch>`
  into the work branch when conflict-free (phase 0, and before phase 4's check), never into a
  protected branch, never pushed; a conflict stops the sprint. Reason: sprints run unattended,
  and a stop at phase 0 waits until someone comes back.
- C5, **decided 2026-10-30:** a profile key, but setup *recommends* `conventional` where the
  release derives the bump from commit types (claude-control, this repo), `plain` elsewhere. It
  changes future subjects, not history.
- Flaky in a blocking step, **decided 2026-10-30:** NO, not a warning (unlike `/release-prep`'s
  "GO with warnings"). Revisit if it produces chronic NOs that nobody fixes.
- C19, **decided 2026-11-19:** the release job is not run before the merge - not on the PR ("the
  same thing runs twice", the reasoning that took the PR lane out of `deploy.yml` the same
  morning) and not by an agent through `gh` (nothing is started on GitHub automatically). The
  cause is fought instead (C16, C17), and the verdict stops implying a proof it does not have
  (C18). No overhead is added to the release.
- C18, **decided 2026-11-19:** a release job that has never run on a runner is `NO`, not
  `UNVERIFIED`. Revisit if `/release-check`'s record counts it as `not confirmed` release after
  release.
- **Proposal, not done — tech-rules `/release-prep`:** keep it as the "everything" run (perf,
  advisory platforms, all flows, a report file), but let its phase 0 steps 5–6 (merge + CI
  conditions) defer to `.claude/commands/release-check.md` when a project has it, and align the
  vocabulary (`GO` / `NO-GO` ↔ `yes` / `NO` / `UNVERIFIED`). Without ai-scrum it keeps its own
  method. tech-rules stays untouched until that is decided.

## 7. Reproduce

In a project with ai-scrum: `/release-check` (all of it) or `/release-check base` (seconds).
By hand — what GitHub checks on a PR from `dev` to `main`, the merge, not `dev` (git ≥ 2.38):

```bash
git fetch origin
git log --oneline --no-merges dev..origin/main      # commits dev lacks, e.g. the release commit
tree=$(git merge-tree --write-tree origin/main dev)  # non-zero exit = the PR would conflict
commit=$(git commit-tree "$tree" -p origin/main -p dev -m "PR merge simulation")
git worktree add --detach ../pr-merge "$commit"
(cd ../pr-merge && pwsh -File scripts/check-notes.ps1)   # or any step of the PR lane
git worktree remove --force ../pr-merge
```

Nothing is referenced or committed; the simulated commit is garbage-collected.

## 8. Adding an incident

A project on ai-scrum ≥ 4.10.0 finds most of them itself: a `missed` in a sprint's first line or
its `review.md` carries the row ready to paste. Then:

1. A row in §2: date, project and run/PR/commit, the failing step's message verbatim, the
   sprint's `releasable:` line if there was one, the mechanisms.
2. No mechanism fits → a new M8 in §3 with its evidence.
3. A fix shipped → a row in §4 and the status in §5. A countermeasure that should have
   prevented the incident and did not → say so in its status.
4. Update the header: count, last incident, next step.

Evidence without a token, for public repos: `api.github.com/repos/<owner>/<repo>/actions/runs`,
`…/actions/runs/<id>/jobs` (failing step), `…/check-runs/<job id>/annotations` (the message).
The sprint verdict is never in the repository (phase 4 step 5) — it is in the session transcript
under `~/.claude/projects/<project>/`.

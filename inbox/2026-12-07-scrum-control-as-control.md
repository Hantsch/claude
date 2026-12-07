# Scrum Control becomes the control: cards, direct work and a lighter test rule

*Draft, 2026-12-07. Not shipped by any plugin. Source: the owner's review of his workflow on
2026-12-07. Decisions marked "owner" are his; everything else is a proposal.*

## 1. Summary

ai-scrum's core is good: a feature goes in and gets built. Three things are missing or cost too
much (the owner's findings):

- **What needs him is invisible.** Questions, checks and merges sit in files or inside long prose
  ("versteckt in files oder begraben unter ewig langen prosa"). In one project the roadmap's
  "waiting on the user" line had grown to more than a dozen items in one sentence.
- **Too many tests.** "Mehr Tests fixen als implementieren." Measured in that project over 30 days:
  48 % of all changed code lines were test files, and 132 of about 540 stories were tech debt, at
  least 46 of them about tests and the gate itself.
- **Learning does not carry.** A correction given once (a design rule, a recurring bug) is made
  again in the next story.

One rule causes the first two: *"Acceptance is the test suite, not a person with a click list"*
(profile `## Acceptance`). It turns every criterion into an automated test and leaves no place for
the person.

Direction: ai-scrum keeps its core and gains **cards**, a **direct way of working** and a
**lighter test rule**. Scrum Control turns from an overview into the place where the owner steers
his projects. Later a connector lets a remote agent use the same control.

## 2. Decisions

| Topic | Decision | By |
| --- | --- | --- |
| What needs the owner | A card in a list, never prose | owner |
| Card format | Kind, context, task, evidence, answer (section 3) | owner |
| Where cards are shown | Scrum Control first; a remote agent host later | owner |
| Scrum Control | Control, not a dashboard ("heißt ja Control und nicht Dashboard") | owner |
| Window, not tray | The owner uses the app as a window. Everything new is built for the main window; the tray popover gets no inbox. Removing the existing tray is not decided | owner |
| Inbox layout | Variant 1 of the prototype: a list of cards on the left, the selected card on the right (`scrum-control-prototypes/v1-inbox.html`) | owner |
| Way of working | Chosen per order: direct (refine + build) or a sprint | owner |
| Tests | Every story is tested in itself; the full test runs on demand after several stories | owner |
| Order | ai-scrum first, then the app, then the connector | owner |
| Push and merge | Stay the owner's click | existing rule |
| Where cards live | Versioned in the project (`docs/asks/`), so the history is there when knowledge is condensed later | owner |
| Does a card hold work | No by default: do first, change it if it does not fit. Only a critical or decisive matter holds work, because waiting costs the owner more time than a correction | owner |
| Open questions of a story | Chosen at the go: "ask first" (the refine round puts them to the owner, as today) or "build first" (the agent takes its recommendation and records each assumption as a card) | owner |
| Which criteria get a test | Proposed: section 5 | open |

## 3. The card

```
DO · <project> · blocks: the next deploy

Context   The engine pin points at commits that exist only locally.
          The deploy checks that and stops.
Task      1. In engine/: git push
          2. Merge dev into main, push
Evidence  none
Answer    [Done]  [Later]  [Discuss]
```

- **Kind:** `decide` (options, the first one is the recommendation), `do` (numbered steps) or
  `look` (what to open, what to expect, with a screenshot).
- **Context:** at most three sentences, plus project, story and what the card blocks.
- **Holds:** nothing, by default. The work goes on with the recommendation, and the card says
  what was assumed, so the owner can overturn it; the correction is then a fix or a new story. A
  card holds work only when the matter is critical or decisive: hard or costly to undo, or
  something later stories build on (architecture, data model, security, a public contract).
- **Answer:** a choice or free text. "Discuss" opens a conversation about this card.
- **Rule:** what needs the owner exists only as a card. A report, review or roadmap may link a
  card, but must not carry the request itself.
- **Life:** open → answered → closed. The next workflow step reads the answer, acts on it
  (a decision goes into the story, feedback becomes a fix or a new story) and closes the card.

Where a card replaces today's prose:

| Today | Card |
| --- | --- |
| `## Open Questions` of a story that stays `draft` (`/refine`, sprint clarification round) | `decide`, one per question |
| `manual residue` lines and `testplan.md` | `look` or `do`, one per criterion |
| "Waiting on the user" in the roadmap (merge, push, a device check) | `do`; the roadmap line becomes a count and a link |
| A blocked story | `decide` |
| `releasable: NO` or `UNVERIFIED` | `do` or `decide`, with what went red |

## 4. Ways of working

`/sprint` already runs in phases. They become steps the owner can call one by one:

| Step | What runs | Today |
| --- | --- | --- |
| **Direct** | refine, build, the story's own tests, one commit, per story | phases 1b and 2 |
| **Full test** | the regression gate; a red result is traced back to its story | phase 2b |
| **Release check** | the merge into the release branch under CI conditions | phase 4, `/release-check` |
| **Sprint** | all of it in one run, with the sprint document and the review | phases 0 to 4 |

"Do these five things, then run the full test" is Direct five times and Full test once.

## 5. Acceptance and tests

Each criterion is proven in exactly one of three ways:

- **Test:** logic, rules, data, permissions, protocol. Cheap unit tests.
- **Card:** look, layout, wording, feel. A `look` card with a screenshot, not an end-to-end test.
- **Core journey:** one end-to-end flow per journey, not one per criterion.

Further tests come from incidents: a bug that reached the owner, or broke the build, gets a
regression test at the lowest level that catches it. The full regression runs in Full test and
Release check only, never after every story.

## 6. Scrum Control as control

| Part | What the owner does there |
| --- | --- |
| Inbox | Sees every open card across all projects, opens one, answers it |
| Intake | Drops an unrefined feature into a project and chooses Direct or Sprint |
| Board per project | Sees stories by state: being built, waiting for acceptance, waiting on a decision |
| Runs | Starts and stops Direct, Full test, Release check and Sprint |
| Release | Says "make this releasable" and sees what is still open |

Two written rules of the app change on purpose (`apps/scrum-control/CLAUDE.md`):

- **"Read-only"** becomes: the app writes only card answers and intake files, and starts only the
  fixed workflow steps. It never edits code, stories or Claude Code's state.
- **"Network: no outbound requests"** gets a third exception when the connector comes.

"One scrum parser" stays: `scan.ts` reads the cards, for the mod and the app.

## 7. Project knowledge

Agents do not learn; files do. A correction carries only when it is in the right place, short and
checked.

1. Feedback on a card is sorted: a single case or a rule.
2. A rule goes into the project's knowledge (design system, project rules), with a check where one
   is possible (lint, reference screen, test).
3. Every spec names the rules that apply to its story.
4. Repeats are counted: the third time the same correction is given, a rule and a check are
   proposed.

A project's finished stories and sprint reviews can seed this once: incidents (where it broke
repeatedly), corrections (what the owner had to sharpen) and decisions (with their dates). Not
what was built: the code says that.

## 8. Later: the connector

A remote agent (a product owner for the owner's projects) uses the same fixed steps through Scrum
Control: it sorts the intake, runs simple things on its own, judges reports with their
screenshots and brings the rest to the owner as cards.

- The PC connects outwards; the list of allowed projects lives on the PC.
- Fixed steps only, never a free shell. Push and merge stay the owner's.
- Repositories of an employer only with the employer's consent.

## 9. Slices

1. Cards in ai-scrum: the format, written at every place of section 3, answers read and closed.
2. Scrum Control inbox: the list across projects, the card, the answer.
3. Direct and Full test as steps of their own.
4. The test rule of section 5.
5. Scrum Control intake, runs and the board per project.
6. Project knowledge and the one-time seed from history.
7. The connector and the remote product owner (its concept belongs to the host project).

## 10. Open points

1. **"Ask first" or "build first":** which one a run takes when the go names neither (proposed:
   "ask first", today's behaviour), and whether a critical question holds its story in "build
   first" too (proposed: yes, that story only).
2. **Many unanswered cards:** whether they should slow new work at all. The owner prefers the
   work to go on.
3. **How Scrum Control starts a run:** headless, or by opening a session the owner sees.
   Permissions decide this.
4. **`testplan.md`:** replaced by cards, or kept for `testplan: required`.
5. **Stages:** whether "full test only on demand" also holds in stage `stable` and `live`.
6. **Names:** the Direct step, card ids.

## 11. Where it stands (2026-12-07)

Branch `feat/ask-cards`, local only: not pushed, not merged into `main`.

| Slice | State |
| --- | --- |
| 1. Cards in ai-scrum | Built (`plugins/ai-scrum`), the format sharpened (below). The validator passes. It is workflow text and has not run in a real sprint yet. |
| 2. Scrum Control inbox | The prototype (`inbox/scrum-control-prototypes/`, open `index.html`; the owner chose variant 1) and the reading half: `scan.ts` reads the cards. No app code yet. |
| 3 to 7 | Not started. |

Not checked in the prototype: opening it from disk, the light theme of variant 2, the smallest
window size. Its sample cards still have the shape from before the sharpening.

**Done on the way to the inbox:**

1. **The card format is sharpened** in ai-scrum (`templates/asks-readme.md`, the five workflow
   commands, the changelog):
   - Options are `1. **Label**: explanation`, and option 1 is the recommendation.
   - `do` and `look` end their numbered steps with one line `Expect: …`, never a step.
   - `## Answer`: the first line is the option's number and label (`1. CSV only`) or `Done`,
     every further line a note; anything else is free text.
   - Frontmatter key `assumed`: `none`, or the number of the option the work went on with.
     Every command writes `none` today; a number comes with "build first" (open point 1).
   - `Expect:` and `Done` are fixed English words, like the headings.
2. **`scan.ts` reads the cards** into the state contract (`plugins/scrum-cockpit/types/index.d.ts`):
   - `Snapshot.cards`: every card outside `done/`, open and answered, with kind, title, story
     and the story's title (also of a story in `done/`), sprint, `holds`, `assumed`, context,
     options or steps with `expect`, evidence paths and the parsed answer. Texts keep their
     inline markdown. `path` is the file from the project root, which is what the app writes
     an answer to.
   - `Snapshot.closedCards` counts `done/`; `openCards(snap)` are those still waiting.
   - A card in the older shape is still read (no bold label, `(recommended)`, a numbered
     `Expect:` step); an answer on an `open` card is read too, so the app can say that the
     status line was forgotten.
   - The mod shows nothing of it (its `REFERENCE.md`, "Known gaps"), so neither the mod nor
     the app has release notes for it: its commit needs `[skip release]`. The mod's tests
     (27) and the app's (805) pass.

**Next:**

3. **The app:** rewrite the "Read-only" rule (section 6) in `apps/scrum-control/CLAUDE.md` and
   its `docs/CONCEPT.md` first, then build the Inbox tab as in variant 1. An answer is written
   into the card (`## Answer`, `status: answered`); "Later" stays inside the app; "Discuss"
   focuses the project's window. Found while reading the app:
   - Its watcher covers the profile's folder and the sprints path only. The cards folder has to
     join the watch targets, or a new card shows at the next rescan and not before.
   - `core/scrum/parser.ts` re-exports `Snapshot`, `Sprint` and `Story`; `Card` joins them.
   - The sentence "a change that must be made there is type-level only" under "One scrum
     parser" no longer holds as written and belongs to the same rewrite.
   - Whether a card is committed is not in the snapshot (the scanner has no git): the app
     reads it from git.

**Waiting on the owner:**

- Try slice 1 in a small project: point the marketplace at this working tree, run
  `/ai-scrum:setup`, send a story with an open question through `/refine`, and expect a file
  `docs/asks/A001-….md` whose options are `1. **Label**: explanation`.
- Then merge `feat/ask-cards` into `main` and push; that releases ai-scrum 4.15.0, and nothing
  else as long as the `scan.ts` commit carries `[skip release]`.

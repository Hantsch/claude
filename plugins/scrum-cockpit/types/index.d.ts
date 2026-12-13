export type ScrumPlugin = 'ai-scrum' | 'tech-rules'

// One plugin's three versions: what the project's lock records, what Claude
// Code has installed, and what the marketplace offers since its last refresh.
export type VersionCheck = {
  plugin: ScrumPlugin
  inProject: string | null
  installed: string | null
  latest: string | null
  marketplace: string | null
}

export type Milestone = {
  id: string
  name: string
  status: string
  sprints: string[]
  note: string
}

export type SprintStory = { id: string; title: string; isDone: boolean }

// Where a running sprint stands, read off its progress.md trail: the phase,
// and in the build phase the story in focus and the step it is on.
export type SprintPhase = 'planned' | 'clarify' | 'refine' | 'build' | 'gate' | 'review' | 'release' | 'done'

export type StoryStage = 'implement' | 'verify' | 'review' | 'done' | 'blocked'

export type SprintFlow = {
  phase: SprintPhase
  // The stories of the refine round, as its trail line names them.
  refineIds: string[]
  // The story the trail last names, while the sprint builds.
  focus: string | null
  stage: StoryStage | null
  // What the stage is on: `D4 Migration & Repository`, `review 2 (hard)`, a gate suite.
  step: string | null
  // The trail's own timestamp of the step's start, as written.
  stepAt: string | null
  // Minutes each finished story took, from `build · started` to `story · done`.
  storyMinutes: Record<string, number>
}

export type Sprint = {
  id: string
  title: string
  status: string
  milestone: string
  stories: SprintStory[]
  lastTrail: string | null
  flow: SprintFlow
  // When progress.md was last written (ms), the trail's heartbeat.
  trailAt: number | null
}

export type Story = {
  id: string
  title: string
  status: string
  // `debt` for a tech-debt story, else `feature`.
  kind: string
  deliverablesDone: number
  deliverablesTotal: number
  // The `## Requirement` and `## Acceptance Criteria` text, as paragraphs.
  requirement: string[]
  criteria: string[]
}

// The model and effort a project command runs with, from its frontmatter.
export type Launch = { model: string | null; effort: string | null }

// The profile's `## Branching` values, and the repository's local branches to pick from.
export type Branching = {
  base: string
  // `sprint-branch: false` commits on `base` itself; a profile without the key means true.
  isSprintBranch: boolean
  pattern: string
  isAutoCommit: boolean
  protectedBranches: string[]
  branches: string[]
}

// The release check as `.git/ai-scrum/trail.md` tells it: the last step `/sprint` phase 4 or
// `/release-check` started, whether it has ended, and the verdict it ended with.
export type ReleaseState = {
  // The sprint whose phase 4 it belongs to, null when it was run by hand.
  sprint: string | null
  // `roadmap-check` or `release-check`.
  step: string
  isRunning: boolean
  // The trail's own timestamp of the step's start, and of its end.
  startedAt: string | null
  endedAt: string | null
  // The log a running check writes to.
  watch: string | null
  // The last verdict line, `releasable: yes · …`, and its first word.
  verdict: string | null
  // `not tracked`: `/sprint` skipped the check in stage prototype or mvp.
  kind: 'yes' | 'NO' | 'UNVERIFIED' | 'not tracked' | null
}

// One advice bullet of the roadmap's `## Stage`, as `/roadmap check` wrote it.
export type StageAdvice = {
  text: string
  // The first backticked `/command` of the line, run by its button.
  command: string | null
  // The sprint since which the advice stands, `S07`.
  since: string | null
}

// The profile's stage and what `/roadmap check` last made of it.
export type StageState = {
  // `prototype | mvp | stable | live`; a profile without the key is `live`, `isDefault` then.
  name: string
  isDefault: boolean
  signals: string[]
  advice: StageAdvice[]
}

// The roadmap's `## Tech debt` bullets plus the open stories with `kind: debt`.
export type TechDebt = {
  count: number
  // The profile's `tech-debt-limit`, 10 without the key; 0 = no limit.
  limit: number
  roadmapItems: number
  stories: string[]
}

// Stories done since the newest solution-architect review.
export type ArchitectReview = {
  // The profile's `architect-review-every`, 20 without the key; 0 = off.
  every: number
  // Story lines of done/INDEX.md now, less the `stories-done` the review noted; all of them
  // when there is no review yet.
  since: number
  // The newest review's date, null when there is none.
  lastReview: string | null
  // Whether tech-rules installed the `/solution-architect` skill in the project.
  hasSkill: boolean
}

// The verdicts in `.git/ai-scrum/release-checks.jsonl`, against what GitHub then did.
export type ReleaseRecord = {
  // Closed records, newest first, while GitHub was green.
  streak: number
  // `yes`, then red on GitHub: the head, the check's time and what went red.
  missed: { head: string; at: string; red: string }[]
  notConfirmed: number
  pending: number
  total: number
}

// The profile's `## Release` values, as written; null for a key the profile lacks.
export type ReleaseProfile = {
  branch: string | null
  verify: string | null
  plan: string | null
  dryRun: string | null
  changelogStyle: string | null
  commitStyle: string | null
}

// One option of a `decide` card, `1. **Label**: explanation`. Option 1 is the recommendation.
export type CardOption = {
  // Its place in the list, from 1: the number an answer names.
  number: number
  label: string
  // The explanation after the label, '' when the option has none.
  text: string
}

// What stands under a card's `## Answer`: the choice in its first line, the note below it.
export type CardAnswer = {
  // The option the first line names (`2. JSON only`); null for `Done` and for free text.
  option: number | null
  // The first line is `Done`.
  isDone: boolean
  // The lines below the choice; for free text, every line.
  note: string[]
}

// One card of the cards folder (the profile's `asks-path`): something that waits on the user.
// Its texts keep their inline markdown (code spans, links, bold), hard-wrapped lines joined.
export type Card = {
  // `A007`. Ids run per project, so across projects a card is its project and its id.
  id: string
  // The file, from the project root: `docs/asks/A007-export-format.md`.
  path: string
  kind: 'decide' | 'do' | 'look'
  // A `closed` card is in `done/` and only counted (`Snapshot.closedCards`).
  status: 'open' | 'answered'
  title: string
  // The story the card belongs to and its title (also of a story in `done/`), null for none.
  story: string | null
  storyTitle: string | null
  sprint: string | null
  // What waits for the answer, as written; null for `holds: nothing`.
  holds: string | null
  // The option the work went on with; null for `assumed: none`.
  assumed: number | null
  created: string | null
  context: string[]
  // `decide`: the options. `do` and `look`: the steps and the `Expect:` line.
  options: CardOption[]
  steps: string[]
  expect: string | null
  // Paths to screenshots or logs, as written; empty for `none`.
  evidence: string[]
  // Null while `## Answer` is empty. Set on an `open` card: the status line was forgotten.
  answer: CardAnswer | null
}

// One intake file of the profile's `intake-path` (default `docs/intake`): an idea that reached the
// project. `/roadmap plan` turns an `open` one into a story and sets it `taken` with the story id;
// `dropped` is the owner's, by hand.
export type IntakeItem = {
  id: string
  // The file, from the project root.
  path: string
  title: string
  status: 'open' | 'taken' | 'dropped'
  source: string
  created: string | null
  // The first story that took it; null for `story: none`.
  story: string | null
  // Every story cut from it, as typed: `story: 612, 615` gives both.
  storyIds: string[]
  // What became of those stories, one per id in `storyIds`; `scan` fills it, `parseIntake` leaves
  // it empty.
  stories: IntakeStory[]
  // The court's order, lower first; null without the optional `rank`.
  rank: number | null
  // Where the card stands; `bereit` without the optional `column` line.
  column: 'konzept' | 'bereit'
  // The idea's text, the body of the file.
  text: string
}

// A story cut from an idea, found as an open story file, a file in `<requirements>/done/` or only
// its `done/INDEX.md` line (`042` and `42` are the same story). An id found nowhere has status
// `unknown` and its id as title.
// One plan result of `<intake>/plans/*.md`, written by the court's /work: what planning a card in Konzept
// came to, as stories or as a concept with phases. `from` is the file's `source`.
export type PlanResult = {
  card: string
  from: 'intake' | 'idea'
  path: string
  choice: 'stories' | 'concept'
  why: string
  // The concept's path from the project root; null for `none`.
  concept: string | null
  planned: string | null
  stories: { id: string; title: string; sentence: string }[]
  phases: { number: number; title: string; text: string }[]
  assumptions: string[]
  // `card` is the ask card (`A034`) that carries the question, null without one.
  questions: { text: string; card: string | null }[]
}

export type IntakeStory = {
  // The story's own id once found, else as the intake file typed it.
  id: string
  title: string
  // The open file's frontmatter status; `done` for a story in `done/`.
  status: string
  // An open story: the open sprint whose `## Stories` lists it. A done one: its index line's
  // sprint slot, else the sprint whose list names it. Null when none does.
  sprint: string | null
  // YYYY-MM-DDTHH:MM: for a done story whose sprint is done, the local moment of that sprint's last
  // timestamped progress line. Null without a sprint, while the sprint runs, or without a timestamp.
  doneOn: string | null
}

// One file of the profile's `ideas-path` (no default): a project's own idea note. The frontmatter keys
// `title`, `summary`, `created`, `stories` and `intake` win; a plain note gets them from its text.
export type Idea = {
  // The file name without `.md`.
  id: string
  title: string
  // One line: the first paragraph that is no heading and no `State:` line.
  summary: string
  // YYYY-MM-DD, from `created` or the first date in the first ten lines; null without.
  date: string | null
  // What became of each story the idea names, resolved like an intake item's.
  stories: IntakeStory[]
  // The court idea id the note came from (`idee-12`); null without.
  intake: string | null
  // The section of the idea folder's ORDER.md that names it; null for an idea not named or no file.
  column: 'bereit' | 'konzept' | 'offen' | null
}

// One line of the friction file (`friction-path`, default `docs/friction.md`):
// `- YYYY-MM-DD · /<command> · <story, sprint or -> · <cost> → <avoid>[ · cause: project|tech-rules|workflow]`.
export type FrictionNote = {
  date: string
  // The command without its leading slash.
  command: string
  // The story or sprint id as written; `-` stays the string `-`.
  ref: string
  // What cost time, and what would have avoided it.
  cost: string
  avoid: string
  // Null without the optional `cause`.
  cause: string | null
}

// One block of a story section, its inline markdown kept (code spans, bold, links).
export type StoryBlock = {
  // `text`: a paragraph. `item`: a list item. `code`: a fenced block or a table, as written.
  // `heading`: a `###` line inside the section.
  kind: 'text' | 'item' | 'code' | 'heading'
  text: string
  // An item's nesting, 0 for the top level.
  depth: number
  // `- [x]` true, `- [ ]` false; null for an item without a box and for every other kind.
  isChecked: boolean | null
  // What an item starts with when it is a criterion or a deliverable: `AC1`, `D2`.
  label: string | null
  isOrdered: boolean
}

export type StorySectionKey =
  | 'requirement'
  | 'criteria'
  | 'questions'
  | 'decisions'
  | 'plan'
  | 'deliverables'
  | 'hints'
  | 'tests'
  | 'done'
  | 'other'

// One `## ` section of a story file, in file order. Template placeholders and comments are gone,
// and with them a section that held nothing else.
export type StorySection = { key: StorySectionKey; title: string; blocks: StoryBlock[] }

export type PrototypePage = {
  // The file from the project root: `docs/prototypes/settings/a-dense-rows.html`.
  path: string
  // Its `<title>`, else the file name without the extension.
  title: string
}

// One design prototype of the prototypes folder (the profile's `prototypes-path`): a folder of
// static pages, a single page, or a document that only describes one.
export type Prototype = {
  // The folder or file name under the prototypes folder, without `.html` or `.md`: `settings`.
  id: string
  title: string
  // From the project root: the folder, or the single file.
  path: string
  // The page to open first, from the project root; null when it has no page.
  entry: string | null
  pages: PrototypePage[]
  // Its record, from the project root: `README.md` in the folder, or `<id>.md` beside it.
  doc: string | null
  // The record's `status:`, as written; null without one.
  status: string | null
  // The stories the record names (`stories: [563, 562]`).
  stories: string[]
}

// One line of `<requirements>/done/INDEX.md`: `- NNN — title · sprint · result`.
export type DoneStory = {
  id: string
  title: string
  // Null for `—`.
  sprint: string | null
  result: string
}

// A finished story as the list of them shows it: `hasFile` is false once its file was cleaned up
// and only the index line is left.
export type FiledStory = DoneStory & { hasFile: boolean }

// A story in full, for a reader: its frontmatter, its sections as blocks and its prototypes.
export type StoryDetail = {
  id: string
  title: string
  status: string
  kind: string
  created: string | null
  // The file from the project root; null when only `done/INDEX.md` still knows the story.
  path: string | null
  // The file is in `done/`.
  isFiled: boolean
  // From the story's line in `done/INDEX.md`; null for a story that is not done.
  sprint: string | null
  result: string | null
  // The criteria and deliverables that have a box (`- [ ]`), and how many of them are ticked.
  criteriaDone: number
  criteriaTotal: number
  deliverablesDone: number
  deliverablesTotal: number
  // `Change type:` and `Commit message:` of the `## Done` section.
  changeType: string | null
  commit: string | null
  sections: StorySection[]
  // The prototypes the story names, and those whose record names the story.
  prototypes: Prototype[]
}

// What ai-scrum keeps in a project, by kind: `stories` is the requirements folder, `sprints`
// the sprints folder, `cards` the cards folder, `prototypes` the prototypes folder.
export type FootprintKind = 'stories' | 'sprints' | 'cards' | 'prototypes'

export type FootprintGroup = {
  kind: FootprintKind
  files: number
  bytes: number
  // The part that is history (`Footprint.history`).
  historyFiles: number
  historyBytes: number
}

// One thing a cleanup removes as a whole: the file of a finished story, what a finished sprint
// left beside its `sprint.md`, a closed card, a prototype whose stories are all done.
export type FootprintItem = {
  kind: FootprintKind
  // `042`, `S12`, `A007`, `settings`.
  id: string
  title: string
  // Files and folders from the project root; removing them removes the item.
  paths: string[]
  files: number
  bytes: number
  // When its newest file was last written (ms).
  at: number
}

// The weight of a project's ai-scrum files, and what of it is history: finished work whose
// short record stays behind (`done/INDEX.md`, a sprint's `sprint.md`) when the item is removed.
export type Footprint = {
  groups: FootprintGroup[]
  files: number
  bytes: number
  history: FootprintItem[]
}

export type Snapshot = {
  root: string
  hasScrum: boolean
  versions: VersionCheck[]
  phase: string | null
  stage: StageState
  milestones: Milestone[]
  sprints: Sprint[]
  doneSprints: number
  stories: Story[]
  // Finished stories: the files in `done/`, plus the stories `done/INDEX.md` lists whose file is
  // gone (cleaned up).
  doneStories: number
  openTopics: string[]
  // The cards outside `done/`, open and answered, by id; and how many `done/` holds.
  cards: Card[]
  closedCards: number
  // The intake items of `intake-path`, by `rank` then id; a file that could not be read is no item
  // and has one hint line (path and reason) in `intakeSkipped`. No folder: both empty.
  intake: IntakeItem[]
  intakeSkipped: string[]
  // The intake folder from the project root (`docs/intake` by default) and whether it holds ai-scrum's
  // README, the sign that this project's ai-scrum knows the intake.
  intakeFolder: string
  intakeKnown: boolean
  // The plan results of `<intake>/plans/`, newest `planned` first then card; a malformed file has one
  // hint line in `plansSkipped`. No folder: both empty.
  plans: PlanResult[]
  plansSkipped: string[]
  // The asks folder from the project root (`docs/asks` by default).
  asksFolder: string
  // The `ideas-path` folder from the project root; null when the profile has none.
  ideasFolder: string | null
  // The idea files of `ideas-path`, by id; a project without the key has none. A file that could not
  // be read is named (file name) in `ideasSkipped`.
  ideas: Idea[]
  ideasSkipped: string[]
  // The friction file's matching lines: all of them counted, the last 5 (newest first) in `recent`.
  // No file: `{ count: 0, recent: [] }`.
  friction: { count: number; recent: FrictionNote[] }
  techDebt: TechDebt
  architect: ArchitectReview
  launch: Record<string, Launch>
  // Null when the project has no profile.
  branching: Branching | null
  releaseProfile: ReleaseProfile | null
  // A finished sprint (in done/) whose phase 4 is still running.
  releasing: Sprint | null
  release: ReleaseState | null
  record: ReleaseRecord | null
  // The newest release the user-facing changelog names (profile `changelog-path`, `CHANGELOG.md`
  // without the key): the topmost version heading, a tagged one in `version-section` style, and
  // its date when the heading has one: `YYYY-MM-DD`, or `YYYY-MM-DDTHH:MM` with the heading's clock
  // time or, for a day-only heading, the time of a loose tag file written that day. Null for `none`,
  // no file or no released version.
  lastRelease: { version: string; date: string | null } | null
  readAt: number
}

export type AgentRow = {
  key: string
  agentId: string | null
  // The agent that spawned it, null for the main session's.
  parentId: string | null
  // The sprint story it works on, from its description, prompt or parent.
  storyId: string | null
  type: string
  description: string
  model: string | null
  effort: string | null
  status: 'running' | 'done' | 'failed'
  activity: string
  tools: number
  startedAt: number
  endedAt: number | null
  // Its last tool call: an agent quiet for minutes is worth a look.
  activeAt: number
}

declare module 'claude-code' {
  interface PluginState {
    'scrum-cockpit': {
      snapshot: Shaped<Snapshot | null>
      agents: Shaped<AgentRow[]>
      isBandHidden: boolean
      // The story whose text the build card shows unfolded.
      openStory: string | null
      // The idle view's rows shown unfolded: `stage`, `backlog`.
      openRows: string[]
    }
  }
}

import type {
  Branching,
  Card,
  CardAnswer,
  CardOption,
  DoneStory,
  FiledStory,
  Footprint,
  FootprintGroup,
  FootprintItem,
  FootprintKind,
  FrictionNote,
  Idea,
  IntakeItem,
  IntakeStory,
  PlanResult,
  Launch,
  Milestone,
  Prototype,
  PrototypePage,
  ReleaseProfile,
  ReleaseRecord,
  ReleaseState,
  ScrumPlugin,
  Snapshot,
  Sprint,
  SprintFlow,
  SprintStory,
  StageAdvice,
  Story,
  StoryBlock,
  StoryDetail,
  StorySection,
  StorySectionKey,
  VersionCheck,
} from '../types'

// What the scanner needs from the engine, so it runs the same in a test.
// `read` answers null for a missing file, `list` an empty list for a missing
// directory.
export type Reader = {
  read: (path: string) => Promise<string | null>
  list: (path: string) => Promise<{ name: string; isDir: boolean; mtimeMs?: number }[]>
  // The Claude Code config directory (~/.claude or CLAUDE_CONFIG_DIR).
  configDir: string | null
}

const PLUGINS: ScrumPlugin[] = ['ai-scrum', 'tech-rules']
const COMMANDS = ['refine', 'build', 'sprint', 'roadmap', 'concept', 'release-check']
// A user-invocable skill tech-rules installs; it runs as `/solution-architect` like a command.
const ARCHITECT_SKILL = '.claude/skills/solution-architect/SKILL.md'
// The review files `/solution-architect` writes, `2026-10-12-solution-review.md`.
const REVIEW_FILE = /^(\d{4}-\d{2}-\d{2})-solution-review\.md$/
// The cards ai-scrum writes into `asks-path`, `A007-export-format.md`; its README is none.
const CARD_FILE = /^A\d+.*\.md$/
// The intake items ai-scrum keeps in `intake-path`, one file per idea, `idea-7f3a.md`; its README is none.
// An idea file: any `.md` but the index and the README; subfolders are never read.
const IDEA_ID = /^[a-z0-9][a-z0-9-]*$/
const IDEA_FILE = /^(?!(?:readme|order)\.md$).+\.md$/i
const INTAKE_FILE = /^(?!readme\.md$)[a-z0-9][a-z0-9-]*\.md$/i
// A plan result the court's /work writes, any `.md` but the README, directly in `<intake>/plans/`.
const PLAN_FILE = /^(?!readme\.md$).+\.md$/i
const LIST_ITEM = /^(?:\d+[.)]|[-*])\s+/
const EXPECT = /^Expect:\s*/i

const lines = (text: string) => text.split(/\r?\n/)

const stripLinks = (text: string) =>
  text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/`/g, '')

const isPlaceholder = (text: string) => /^\s*<.*>?\s*$/.test(text) || text.includes('<')

export function frontmatter(text: string): Record<string, string> {
  const all = lines(text)
  const out: Record<string, string> = {}
  if (all[0]?.trim() !== '---') return out
  for (const line of all.slice(1)) {
    if (line.trim() === '---') break
    const m = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
    if (m?.[1] !== undefined) out[m[1]] = (m[2] ?? '').replace(/(^|\s+)#.*$/, '').trim()
  }
  return out
}

// The lines under the first `## ` heading that matches, up to the next one.
export function section(text: string, heading: RegExp): { title: string; body: string[] } | null {
  const all = lines(text)
  const start = all.findIndex(l => /^##\s/.test(l) && heading.test(l.replace(/^##\s+/, '')))
  if (start < 0) return null
  const rest = all.slice(start + 1)
  const end = rest.findIndex(l => /^##\s/.test(l))
  return {
    title: (all[start] ?? '').replace(/^##\s+/, '').trim(),
    body: end < 0 ? rest : rest.slice(0, end),
  }
}

// The first markdown table in `body`, cells trimmed, separator rows dropped.
export function table(body: string[]): { header: string[]; rows: string[][] } {
  const cells = (l: string) =>
    l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim())
  const start = body.findIndex(l => l.trim().startsWith('|'))
  if (start < 0) return { header: [], rows: [] }
  const block: string[] = []
  for (const l of body.slice(start)) {
    if (!l.trim().startsWith('|')) break
    block.push(l)
  }
  const [head, ...rest] = block
  return {
    header: head === undefined ? [] : cells(head),
    rows: rest.filter(l => !/^[\s|:-]+$/.test(l)).map(cells),
  }
}

const column = (header: string[], name: RegExp) => header.findIndex(h => name.test(h))

const at = (row: string[], index: number) => (index < 0 ? '' : (row[index] ?? ''))

export function parseRoadmap(text: string) {
  const current = section(text, /^Current phase/i)
  const milestones: Milestone[] = []
  let phase: string | null = null
  if (current !== null) {
    const named = current.title.replace(/^Current phase:?\s*/i, '').trim()
    const firstLine = current.body.find(l => l.trim() !== '' && !l.trim().startsWith('|'))
    phase = named !== '' ? named : firstLine === undefined ? null : stripLinks(firstLine).trim()
    const { header, rows } = table(current.body)
    const name = column(header, /milestone/i)
    const status = column(header, /status/i)
    const sprint = column(header, /sprint/i)
    const note = column(header, /note/i)
    for (const row of rows) {
      const id = at(row, 0)
      if (id === '' || isPlaceholder(id)) continue
      milestones.push({
        id,
        name: stripLinks(at(row, name)),
        status: stripLinks(at(row, status)).replace(/\*/g, ''),
        sprints: at(row, sprint).match(/S\d+/g) ?? [],
        note: stripLinks(at(row, note)),
      })
    }
    // Roadmaps from before ai-scrum 4 give each milestone a heading,
    // `### M5 — Name — ✔ accepted (date)`, and a `Sprints:` line below it.
    if (rows.length === 0) {
      current.body.forEach((l, i) => {
        const m = /^###\s+(M[\w.]+)\s+[—–-]\s+(.*)$/.exec(l)
        if (m?.[1] === undefined) return
        const parts = (m[2] ?? '').split(/\s+[—–]\s+/)
        const next = current.body.slice(i + 1).findIndex(x => /^###\s/.test(x))
        const block = current.body.slice(i + 1, next < 0 ? undefined : i + 1 + next)
        const sprintLine = block.find(x => /^Sprints?:/i.test(x)) ?? ''
        milestones.push({
          id: m[1],
          name: stripLinks(parts[0] ?? ''),
          status: stripLinks(parts.slice(1).join(' — ')) || 'planned',
          sprints: sprintLine.match(/S\d+/g)?.filter((s, j, all) => all.indexOf(s) === j) ?? [],
          note: '',
        })
      })
    }
  }
  const openTopics = table(section(text, /^Open/i)?.body ?? []).rows
    .map(r => stripLinks(at(r, 0)))
    .filter(t => t !== '' && !isPlaceholder(t))
  // "Tech debt" was "Follow-ups worth doing" before stages; a placeholder line has a `<`.
  const debtItems = (section(text, /^(Tech debt|Follow-ups)/i)?.body ?? []).filter(
    l => /^\s*[-*]\s+/.test(l) && !l.includes('<'),
  ).length
  // `/roadmap check` writes `## Stage`: a `Stage: mvp · signals: a, b` line, then its advice.
  const stageBody = section(text, /^Stage\b/i)?.body ?? []
  const stageLine = stageBody.find(l => /^\s*Stage:/i.test(l) && !l.includes('<')) ?? ''
  const signals = (/·\s*signals:\s*(.*)$/i.exec(stageLine)?.[1] ?? '')
    .split(/\s*,\s*/)
    .map(x => stripLinks(x).trim())
    .filter(x => x !== '' && x !== 'none')
  const advice = stageBody
    .filter(l => /^\s*[-*]\s+/.test(l))
    .map(parseAdvice)
    .filter((a): a is StageAdvice => a !== null)
  return { phase, milestones, openTopics, debtItems, signals, advice }
}

// One advice bullet of the roadmap's `## Stage`, `- <advice> — `/command` · since S07`. The
// command is the first backticked span that starts with `/`; a placeholder line has a `<`.
export function parseAdvice(line: string): StageAdvice | null {
  const l = line.replace(/^\s*[-*]\s+/, '').trim()
  if (l === '' || l.includes('<')) return null
  const since = /·\s*since\s+(\S+)\s*$/i.exec(l)?.[1] ?? null
  const text = stripLinks(l.replace(/\s*·\s*since\s+\S+\s*$/i, '').replace(/\s+[—–-]+\s+`\/[^`]*`.*$/, '')).trim()
  return { text, command: /`(\/[^`]+)`/.exec(l)?.[1]?.trim() ?? null, since }
}

// Minutes since an arbitrary epoch, from a trail timestamp (`2026-10-28 10:41`,
// or a bare `09:52:01`); only differences between two of them mean anything.
export function clockMinutes(text: string): number | null {
  const m = /^(?:(\d{4})-(\d{2})-(\d{2})[ T])?(\d{1,2}):(\d{2})/.exec(text.trim())
  if (m === null) return null
  const day = m[1] === undefined ? 0 : Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 60_000
  return day + Number(m[4]) * 60 + Number(m[5])
}

// The `HH:mm` of a trail timestamp.
export const clockOf = (text: string | null) => (text === null ? null : (/\d{1,2}:\d{2}/.exec(text)?.[0] ?? text))

// The story ids a trail line names, a range such as `001-007` expanded with its padding.
function idsOf(text: string): string[] {
  return [...text.matchAll(/(\d+)(?:\s*[-–]\s*(\d+))?/g)].flatMap(([, from = '', to]) => {
    const a = Number(from)
    const b = Number(to)
    if (to === undefined || b < a || b - a > 100) return to === undefined ? [from] : [from, to]
    return Array.from({ length: b - a + 1 }, (_, i) => String(a + i).padStart(from.length, '0'))
  })
}

// Walks progress.md. Its lines are fixed by ai-scrum's sprint.md and build.md:
// `- <ts> · refine · 106 107 · started`, `- <ts> · 107 · build · started`,
// `- <ts> · 107 · D2 <title> · done`, `- <ts> · 107 · verify · started`,
// `- <ts> · 107 · review 1 · started`, `- <ts> · 107 · story · done`,
// `- <ts> · gate · e2e-all · started`, and `blocked: <reason>` for an event.
export function parseTrail(text: string | null, status: string): SprintFlow {
  const flow: SprintFlow = {
    phase: status === 'done' ? 'done' : status === 'in-progress' ? 'clarify' : 'planned',
    refineIds: [],
    focus: null,
    stage: null,
    step: null,
    stepAt: null,
    storyMinutes: {},
  }
  if (text === null || flow.phase !== 'clarify') return flow
  const began: Record<string, number> = {}
  for (const raw of lines(text)) {
    const parts = raw.replace(/^\s*[-*]\s*/, '').split(/\s+·\s+/)
    if (parts.length < 3) continue
    const at = parts[0] ?? ''
    const subject = parts[1] ?? ''
    const event = parts[parts.length - 1] ?? ''
    const what = parts.slice(2, -1).join(' · ')
    const isStart = event === 'started'
    if (subject === 'refine') {
      flow.phase = 'refine'
      flow.refineIds = idsOf(what)
      continue
    }
    if (subject === 'gate') {
      flow.phase = isStart ? 'gate' : 'review'
      flow.stage = null
      flow.step = what
      flow.stepAt = at
      continue
    }
    if (!/^\d+$/.test(subject)) continue
    flow.phase = 'build'
    if (flow.focus !== subject) {
      flow.focus = subject
      flow.step = null
      flow.stepAt = null
    }
    if (event.startsWith('blocked')) {
      flow.stage = 'blocked'
      flow.step = event.replace(/^blocked:?\s*/, '') || what
      flow.stepAt = at
    } else if (what === 'build') {
      flow.stage = 'implement'
      flow.stepAt = at
      const start = clockMinutes(at)
      if (isStart && start !== null) began[subject] = start
    } else if (what === 'story') {
      flow.stage = 'done'
      flow.step = null
      const start = began[subject]
      const end = clockMinutes(at)
      if (start !== undefined && end !== null && end >= start) flow.storyMinutes[subject] = end - start
    } else if (/^D\d+/.test(what)) {
      flow.stage = 'implement'
      flow.step = what
      if (isStart) flow.stepAt = at
    } else if (what === 'verify' || /^review\b/.test(what)) {
      flow.stage = what === 'verify' ? 'verify' : 'review'
      flow.step = what === 'verify' ? null : what
      if (isStart) flow.stepAt = at
    }
  }
  return flow
}

export function parseSprint(
  id: string,
  text: string,
  trail: string | null,
  progress: string | null = null,
  trailAt: number | null = null,
): Sprint {
  const fm = frontmatter(text)
  const heading = lines(text).find(l => /^#\s/.test(l)) ?? ''
  const title = heading.replace(/^#\s+/, '').replace(/^Sprint\s+\S+\s*[—–-]\s*/, '').trim()
  const stories: SprintStory[] = []
  for (const l of section(text, /^Stories/i)?.body ?? []) {
    const m = /^\s*-\s+\[([ xX])\]\s+(\d+)\s*[—–-]?\s*(.*)$/.exec(l)
    if (m?.[2] !== undefined) {
      stories.push({ id: m[2], title: stripLinks(m[3] ?? ''), isDone: m[1] !== ' ' })
    }
  }
  const status = fm['status'] || 'planned'
  return {
    id: fm['sprint'] || id,
    title: isPlaceholder(title) ? '' : title,
    status,
    milestone: fm['milestone'] ?? '',
    stories,
    lastTrail: trail,
    flow: parseTrail(progress, status),
    trailAt,
  }
}

// Walks `.git/ai-scrum/trail.md`, which `/sprint` phase 4 and `/release-check` write once
// progress.md is committed: `- <ts> · <SNN|-> · roadmap-check · started`, `… · done`,
// `- <ts> · S08 · release-check · started · watch <log>` and
// `- <ts> · S08 · release-check · done · releasable: yes · …`. The last line says what runs;
// the verdict is the last `release-check · done` line's, also while a later step runs.
export function parseReleaseTrail(text: string | null): ReleaseState | null {
  if (text === null) return null
  let state: ReleaseState | null = null
  let verdict: string | null = null
  for (const raw of lines(text)) {
    const parts = raw.replace(/^\s*[-*]\s*/, '').split(/\s+·\s+/)
    const [at = '', sprint = '', step = '', event = ''] = parts
    if (parts.length < 4 || !/^(roadmap|release)-check$/.test(step)) continue
    const detail = parts.slice(4).join(' · ')
    // Asserted: TypeScript narrows `state` to its initial null across the loop.
    const prev = state as ReleaseState | null
    const isSame = prev !== null && prev.step === step && prev.sprint === (sprint === '-' ? null : sprint)
    if (event === 'done' && step === 'release-check') verdict = detail === '' ? null : detail
    state = {
      sprint: sprint === '-' || sprint === '' ? null : sprint,
      step,
      isRunning: event === 'started',
      startedAt: event === 'started' ? at : isSame ? (prev?.startedAt ?? null) : null,
      endedAt: event === 'started' ? null : at,
      watch: event === 'started' && detail.startsWith('watch ') ? detail.slice(6).trim() : null,
      verdict,
      kind: null,
    }
  }
  if (state === null) return null
  // `not tracked`: `/sprint` skipped the check, as it does in stage prototype and mvp.
  const kind = /releasable:\s*(yes|NO|UNVERIFIED|not tracked)\b/.exec(verdict ?? '')?.[1]
  return {
    ...state,
    verdict,
    kind: kind === 'yes' || kind === 'NO' || kind === 'UNVERIFIED' || kind === 'not tracked' ? kind : null,
  }
}

// Sums up `.git/ai-scrum/release-checks.jsonl` the way `/release-check` B7 does: the streak
// counts closed records newest first, `green` and `not-confirmed` add one, `missed` and
// `confirmed` end it, `pending` and `superseded` are skipped; the rest is over the last ten.
export function parseReleaseRecord(text: string | null): ReleaseRecord | null {
  if (text === null) return null
  const records = lines(text)
    .filter(l => l.trim() !== '')
    .map(l => parseJson(l))
    .filter(r => typeof r === 'object' && r !== null)
  if (records.length === 0) return null
  const result = (r: unknown) => str(field(field(r, 'outcome'), 'result'))
  let streak = 0
  for (const r of [...records].reverse()) {
    const res = result(r)
    if (res === null || res === 'pending' || res === 'superseded') continue
    if (res !== 'green' && res !== 'not-confirmed') break
    streak += 1
  }
  const recent = records.slice(-10)
  const missed = recent
    .filter(r => result(r) === 'missed')
    .map(r => {
      const pr = str(field(field(r, 'outcome'), 'pr')) ?? ''
      const rel = str(field(field(r, 'outcome'), 'release')) ?? ''
      return {
        head: (str(field(r, 'head')) ?? '').slice(0, 7),
        at: str(field(r, 'at')) ?? '',
        red: pr.startsWith('red') ? pr : rel,
      }
    })
  return {
    streak,
    missed,
    notConfirmed: recent.filter(r => result(r) === 'not-confirmed').length,
    pending: recent.filter(r => result(r) === null || result(r) === 'pending').length,
    total: records.length,
  }
}

// A section's text as paragraphs: hard-wrapped lines joined, a list item or an
// empty line starting a new one, template placeholders and comments dropped.
export function paragraphs(body: string[]): string[] {
  const out: string[] = []
  let isOpen = false
  for (const raw of body) {
    const l = stripLinks(raw).replace(/\*\*/g, '').trim()
    if (l === '' || l.startsWith('<')) {
      isOpen = false
      continue
    }
    if (isOpen && !/^([-*]|\d+\.)\s/.test(l)) out[out.length - 1] += ` ${l}`
    else out.push(l)
    isOpen = true
  }
  return out
}

// A section's text as blocks, its inline markdown kept: hard-wrapped lines joined, a list item,
// an `Expect:` line or an empty line starting a new one, comment lines dropped.
function blocks(body: string[]): string[] {
  const out: string[] = []
  let isOpen = false
  for (const raw of body) {
    const l = raw.trim()
    if (l === '' || l.startsWith('<!--')) {
      isOpen = false
      continue
    }
    if (isOpen && !LIST_ITEM.test(l) && !EXPECT.test(l)) out[out.length - 1] += ` ${l}`
    else out.push(l)
    isOpen = true
  }
  return out
}

// One option of a `decide` card: `**Label**: explanation`. A card from before that shape has
// no bold label; it is cut at the first colon, and its `(recommended)` is dropped.
function parseOption(item: string, index: number): CardOption {
  const bold = /^\*\*(.+?)\*\*(.*)$/.exec(item)
  const cut = item.indexOf(': ')
  const label = bold?.[1] ?? (cut < 0 ? item : item.slice(0, cut))
  const rest = bold === null ? (cut < 0 ? '' : item.slice(cut + 2)) : (bold[2] ?? '')
  const tag = /\s*\(recommended\)\s*/i
  return {
    number: index + 1,
    label: label.replace(/:\s*$/, '').replace(tag, ' ').trim(),
    text: rest.replace(/^\s*\(recommended\)/i, '').replace(/^\s*[:\u2014\u2013]\s*/, '').trim(),
  }
}

// What stands under `## Answer`: `2. JSON only` names an option, `Done` a finished `do` or
// `look`, every further line is the note; anything else is free text, all of it the note.
export function parseAnswer(body: string[], optionCount: number): CardAnswer | null {
  const start = body.findIndex(l => l.trim() !== '' && !l.trim().startsWith('<!--'))
  if (start < 0) return null
  const first = (body[start] ?? '').trim()
  const rest = body.slice(start + 1)
  // `2. JSON only` or a bare `2`; `2 things are missing` is free text.
  const picked = Number(/^(\d+)(?:[.)](?:\s|$)|$)/.exec(first)?.[1] ?? 0)
  if (picked >= 1 && picked <= optionCount) return { option: picked, isDone: false, note: blocks(rest) }
  // `Done`, `Done.` or `Done, but …`; `Done is not possible` is free text.
  const done = /^done(?:\s*[.!:,;\u2014\u2013-]\s*(.*))?$/i.exec(first)
  if (done !== null) return { option: null, isDone: true, note: blocks([done[1] ?? '', ...rest]) }
  return { option: null, isDone: false, note: blocks(body.slice(start)) }
}

// What the user answers with: an option of a `decide` card, `Done` for a `do` or `look` card,
// each with an optional note, or free text.
export type CardReply = { option: number; note?: string } | { isDone: true; note?: string } | { text: string }

// The lines of `## Answer` for a reply, in the shape `parseAnswer` reads: the choice first,
// the note below it. Empty when the reply names no option of the card or holds no text. A
// note line may not start a heading: the section would end there.
export function cardAnswerLines(card: Pick<Card, 'options'>, reply: CardReply): string[] {
  const text = (value: string | undefined) =>
    lines(value ?? '')
      .map(l => l.trim().replace(/^#+\s*/, ''))
      .filter(l => l !== '')
  if ('text' in reply) return text(reply.text)
  if ('option' in reply) {
    const option = card.options.find(o => o.number === reply.option)
    return option === undefined ? [] : [`${option.number}. ${option.label}`, ...text(reply.note)]
  }
  return ['Done', ...text(reply.note)]
}

// The card's text with `status` set and the body of `## Answer` replaced, every other byte
// kept. Null when the text has no frontmatter: it is no card.
function withCardState(text: string, status: string, answer: string[]): string | null {
  const front = /^\uFEFF?---[ \t]*\r?\n[\s\S]*?^---[ \t]*\r?$/m.exec(text)
  if (front === null || front.index !== 0) return null
  const nl = text.includes('\r\n') ? '\r\n' : '\n'
  const line = /^(status:[ \t]*)[^\s#]*(.*?)(\r?)$/m
  const head = line.test(front[0])
    ? front[0].replace(line, (_all, key: string, rest: string, cr: string) => `${key}${status}${rest}${cr}`)
    : front[0].replace(/---[ \t]*\r?$/, `status: ${status}${nl}---`)
  const rest = text.slice(front[0].length)
  const body = answer.length === 0 ? '' : `${nl}${answer.join(nl)}${nl}`
  const heading = /^##[ \t]+Answer\b[^\n]*(?:\n|$)/m.exec(rest)
  if (heading === null) {
    return `${head}${rest}${rest === '' || rest.endsWith('\n') ? '' : nl}${nl}## Answer${nl}${body}`
  }
  const start = heading.index + heading[0].length
  const next = /^##[ \t]/m.exec(rest.slice(start))
  const tail = next === null ? '' : `${nl}${rest.slice(start + next.index)}`
  const title = heading[0].endsWith('\n') ? heading[0] : `${heading[0]}${nl}`
  return `${head}${rest.slice(0, heading.index)}${title}${body}${tail}`
}

// The card answered: `status: answered` and the lines under `## Answer`.
export const withCardAnswer = (text: string, answer: string[]) =>
  answer.length === 0 ? null : withCardState(text, 'answered', answer)

// The answer taken back: `status: open` and `## Answer` empty again.
export const withoutCardAnswer = (text: string) => withCardState(text, 'open', [])

// One card, `<asks>/A007-export-format.md`: frontmatter, `# <title>` and the fixed sections
// Context, Task, Evidence and Answer (ai-scrum's `asks/README.md`). Null for a closed card;
// `path` is the file from the project root.
export function parseCard(path: string, text: string): Card | null {
  const fm = frontmatter(text)
  if (fm['status'] === 'closed') return null
  const fileName = path.slice(path.lastIndexOf('/') + 1)
  const value = (key: string, none: string) => {
    const v = fm[key] ?? ''
    return v === '' || v === none ? null : v
  }
  const body = (heading: RegExp) => section(text, heading)?.body ?? []
  const kind = fm['kind'] === 'decide' || fm['kind'] === 'look' ? fm['kind'] : 'do'
  const task = blocks(body(/^Task\b/i))
  const options =
    kind !== 'decide' ? [] : task.filter(b => LIST_ITEM.test(b)).map((b, i) => parseOption(b.replace(LIST_ITEM, ''), i))
  // An `Expect:` line is no step, also where an older card numbered it as one.
  const steps: string[] = []
  const expect: string[] = []
  for (const block of kind === 'decide' ? [] : task) {
    const item = block.replace(LIST_ITEM, '')
    if (EXPECT.test(item)) expect.push(item.replace(EXPECT, ''))
    else steps.push(item)
  }
  const assumed = parseInt(fm['assumed'] ?? '', 10)
  return {
    id: fm['id'] || (/^A\d+/.exec(fileName)?.[0] ?? fileName),
    path,
    kind,
    status: fm['status'] === 'answered' ? 'answered' : 'open',
    title: (lines(text).find(l => /^#\s/.test(l)) ?? '').replace(/^#\s+/, '').trim(),
    story: value('story', 'none'),
    storyTitle: null,
    sprint: value('sprint', 'none'),
    holds: value('holds', 'nothing'),
    assumed: Number.isNaN(assumed) || assumed < 1 ? null : assumed,
    created: value('created', 'none'),
    context: blocks(body(/^Context\b/i)),
    options,
    steps,
    expect: expect.length === 0 ? null : expect.join(' '),
    evidence: body(/^Evidence\b/i)
      .map(l => l.trim().replace(/^[-*]\s+/, ''))
      .filter(l => l !== '' && !l.startsWith('<!--') && !/^none\.?$/i.test(l))
      .map(l => /^!?\[[^\]]*\]\(([^)]+)\)$/.exec(l)?.[1] ?? l.replace(/`/g, '')),
    answer: parseAnswer(body(/^Answer\b/i), options.length),
  }
}

export function parseStory(fileName: string, text: string): Story {
  const fm = frontmatter(text)
  let done = 0
  let total = 0
  for (const l of section(text, /^Deliverables/i)?.body ?? []) {
    const m = /^\s*-\s+\[([ xX])\]\s+(?:\*\*)?D\d+(?:\*\*)?\s*[—–-]?\s*(.*)$/.exec(l)
    if (m === null) continue
    const rest = (m[2] ?? '').trim()
    if (rest.startsWith('<') || rest.startsWith('...')) continue
    total += 1
    if (m[1] !== ' ') done += 1
  }
  return {
    id: fm['id'] || (/^(\d+)/.exec(fileName)?.[1] ?? fileName),
    title: fm['title'] || fileName.replace(/\.md$/, ''),
    status: fm['status'] || 'draft',
    kind: fm['kind'] || 'feature',
    deliverablesDone: done,
    deliverablesTotal: total,
    requirement: paragraphs(section(text, /^Requirement/i)?.body ?? []),
    criteria: paragraphs(section(text, /^Acceptance Criteria/i)?.body ?? []),
  }
}

const lastLine = (text: string | null) => {
  if (text === null) return null
  const all = lines(text).filter(l => l.trim() !== '')
  return all[all.length - 1]?.trim() ?? null
}

const parseJson = (text: string | null): unknown => {
  if (text === null) return null
  try {
    return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
  } catch {
    return null
  }
}

const field = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined

const str = (value: unknown) => (typeof value === 'string' ? value : null)

const samePath = (a: string, b: string) =>
  a.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() ===
  b.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()

export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/).map(n => parseInt(n, 10) || 0)
  const pb = b.split(/[.-]/).map(n => parseInt(n, 10) || 0)
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

async function versions(r: Reader, root: string): Promise<VersionCheck[]> {
  const installed = field(
    parseJson(r.configDir === null ? null : await r.read(`${r.configDir}/plugins/installed_plugins.json`)),
    'plugins',
  )
  const known = parseJson(
    r.configDir === null ? null : await r.read(`${r.configDir}/plugins/known_marketplaces.json`),
  )
  const out: VersionCheck[] = []
  for (const plugin of PLUGINS) {
    const lock = parseJson(await r.read(`${root}/.claude/${plugin}.lock`))
    const check: VersionCheck = {
      plugin,
      inProject: str(field(lock, `${plugin}-version`)),
      installed: null,
      latest: null,
      marketplace: null,
    }
    // A project or local install for this root wins over the user-wide one,
    // as it does in Claude Code.
    const keys = Object.keys(typeof installed === 'object' && installed !== null ? installed : {})
    for (const key of keys.filter(k => k.startsWith(`${plugin}@`))) {
      const entries = field(installed, key)
      if (!Array.isArray(entries)) continue
      const own = entries.find(
        en => str(field(en, 'scope')) !== 'user' && samePath(str(field(en, 'projectPath')) ?? '', root),
      )
      const user = entries.find(en => str(field(en, 'scope')) === 'user')
      const pick = own ?? user
      if (pick === undefined) continue
      check.installed = str(field(pick, 'version'))
      check.marketplace = key.slice(plugin.length + 1)
      if (own !== undefined) break
    }
    const location = check.marketplace === null ? null : str(field(field(known, check.marketplace), 'installLocation'))
    if (location !== null) {
      const listed = field(parseJson(await r.read(`${location}/.claude-plugin/marketplace.json`)), 'plugins')
      const entry = Array.isArray(listed) ? listed.find(p => field(p, 'name') === plugin) : undefined
      check.latest = str(field(entry, 'version'))
    }
    out.push(check)
  }
  return out
}

// A profile value: the text after `key:` up to a trailing `<!-- -->` comment.
export function profileValue(profile: string, key: string): string | null {
  const m = new RegExp(`^${key}:[ \\t]*(.*?)[ \\t]*(?:<!--.*)?\\r?$`, 'm').exec(profile)
  return m === null ? null : (m[1] ?? '').trim()
}

// The profile with `key` set to `value`, its comment and every other byte kept.
// A missing key goes after `after`, else under `## Branching`, else at the end.
export function withProfileValue(profile: string, key: string, value: string, after: string): string {
  const line = new RegExp(`^(${key}:[ \\t]*)(.*?)([ \\t]*<!--.*?)?(\\r?)$`, 'm')
  if (line.test(profile)) {
    return profile.replace(line, (_all, head: string, _old, comment: string | undefined, cr: string) => `${head}${value}${comment ?? ''}${cr}`)
  }
  const nl = profile.includes('\r\n') ? '\r\n' : '\n'
  const anchor =
    new RegExp(`^${after}:.*?(?=\\r?$)`, 'm').exec(profile) ??
    new RegExp(`^## Branching[ \\t]*(?=\\r?$)`, 'm').exec(profile)
  if (anchor === null) return `${profile}${profile === '' || profile.endsWith('\n') ? '' : nl}${key}: ${value}${nl}`
  const end = anchor.index + anchor[0].length
  return `${profile.slice(0, end)}${nl}${key}: ${value}${profile.slice(end)}`
}

export function parseBranching(profile: string, branches: string[]): Branching {
  const value = (key: string, fallback: string) => {
    const v = profileValue(profile, key)
    return v === null || v === '' ? fallback : v
  }
  return {
    base: value('branch-base', 'main'),
    isSprintBranch: value('sprint-branch', 'true') !== 'false',
    pattern: value('sprint-branch-pattern', 'sprint/{id}'),
    isAutoCommit: value('auto-commit-per-story', 'true') !== 'false',
    protectedBranches: value('protected-branches', '').split(/[\s,]+/).filter(b => b !== '' && b !== 'none'),
    branches,
  }
}

// The profile's `## Release` keys; a profile from before ai-scrum 4.10 has none of them.
export function parseReleaseProfile(profile: string): ReleaseProfile {
  const value = (key: string) => {
    const v = profileValue(profile, key)
    return v === null || v === '' ? null : v
  }
  return {
    branch: value('release-branch'),
    verify: value('release-verify'),
    plan: value('release-plan'),
    dryRun: value('release-dry-run'),
    changelogStyle: value('changelog-style'),
    commitStyle: value('commit-style'),
  }
}

// The profile's `## Stage` keys, defaults filled in. A profile from before stages has none:
// `live` is how ai-scrum behaved before them.
export function parseStageProfile(profile: string) {
  const count = (key: string, fallback: number) => {
    const n = parseInt(profileValue(profile, key) ?? '', 10)
    return Number.isNaN(n) || n < 0 ? fallback : n
  }
  const stage = profileValue(profile, 'stage') ?? ''
  return {
    stage: stage === '' ? 'live' : stage,
    isDefault: stage === '',
    debtLimit: count('tech-debt-limit', 10),
    architectEvery: count('architect-review-every', 20),
  }
}

// The stories `<requirements>/done/INDEX.md` lists, one `- NNN — title · sprint · result` each.
export const indexCount = (text: string | null) => (text ?? '').match(/^- \d+/gm)?.length ?? 0

// The repository's local branches or tags, from the ref folders and packed-refs (a packed tag's
// peeled `^<sha>` line names no ref).
async function localRefs(r: Reader, root: string, kind: 'heads' | 'tags'): Promise<string[]> {
  const out = new Set<string>()
  const walk = async (dir: string, prefix: string, depth: number) => {
    for (const entry of await r.list(dir)) {
      if (!entry.isDir) out.add(`${prefix}${entry.name}`)
      else if (depth < 3) await walk(`${dir}/${entry.name}`, `${prefix}${entry.name}/`, depth + 1)
    }
  }
  await walk(`${root}/.git/refs/${kind}`, '', 0)
  const packed = new RegExp(`^[0-9a-f]+ refs/${kind}/(\\S+?)\\r?$`, 'gm')
  for (const m of ((await r.read(`${root}/.git/packed-refs`)) ?? '').matchAll(packed)) {
    if (m[1] !== undefined) out.add(m[1])
  }
  return [...out].sort()
}

const localBranches = (r: Reader, root: string) => localRefs(r, root, 'heads')

// When a sprint ended: the day and clock time of the last timestamped trail line of its progress.md,
// `- 2026-12-10 14:02 · …` gives `2026-12-10T14:02` (local time, like a release heading's). A trail of
// clock-only lines (`- 09:52:01 · …`) has none.
export function sprintDoneOn(progressText: string): string | null {
  let at: string | null = null
  for (const l of lines(progressText)) {
    const m = /^\s*-\s+(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(l)
    if (m?.[1] !== undefined && m[2] !== undefined) at = `${m[1]}T${m[2]}`
  }
  return at
}

// A local moment as the bridge carries it, `2026-12-13T10:31`.
const localMoment = (d: Date): string => {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`
}

// A release heading with only a day gets its clock time from the tag file written that day, while the tag
// is still a loose ref: without one, a sprint done after a release of the same day would count as released.
async function releaseClock(
  r: Reader,
  root: string,
  release: { version: string; date: string | null } | null,
): Promise<{ version: string; date: string | null } | null> {
  if (release === null || release.date === null || release.date.length > 10) return release
  const tag = (await r.list(`${root}/.git/refs/tags`)).find(
    f => !f.isDir && (f.name === `v${release.version}` || f.name === release.version),
  )
  if (tag?.mtimeMs === undefined) return release
  const at = localMoment(new Date(tag.mtimeMs))
  return at.slice(0, 10) === release.date ? { ...release, date: at } : release
}

// A version in a changelog heading: `0.22.0`, `[1.2.0]`, `v4.18.0`; not part of a longer word.
const HEADING_VERSION = /(?<![\w.])\[?v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)\]?/

// The newest release a changelog names: the topmost `#`–`###` heading with a version, the
// open `Unreleased` block skipped. In `version-section` style the open block is itself a version
// heading, so only one whose version is a tag (`v1.2.0` or `1.2.0`) is released. The date is the
// heading's own ISO date, with its clock time when it has one (`2026-12-13 10:31` gives
// `2026-12-13T10:31`); a heading without one gives a null date, never an older release's.
export function parseLastRelease(
  changelogText: string,
  style: string | null,
  tags: string[],
): { version: string; date: string | null } | null {
  let fenced = false
  for (const l of lines(changelogText)) {
    if (l.trim().startsWith('```')) fenced = !fenced
    const heading = fenced ? null : /^#{1,3}\s+(.*)$/.exec(l)?.[1]
    if (heading === undefined || heading === null || /unreleased/i.test(heading)) continue
    const version = HEADING_VERSION.exec(heading)?.[1]
    if (version === undefined) continue
    if (style === 'version-section' && !tags.includes(version) && !tags.includes(`v${version}`)) continue
    const m = /\b(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?\b/.exec(heading)
    return { version, date: m?.[1] === undefined ? null : m[2] === undefined ? m[1] : `${m[1]}T${m[2]}` }
  }
  return null
}

// `S7` and `S07` name the same sprint: an index line's slot is typed by an agent.
const sameSprint = (a: string, b: string) => {
  const na = /^S(\d+)$/i.exec(a.trim())?.[1]
  const nb = /^S(\d+)$/i.exec(b.trim())?.[1]
  return na !== undefined && nb !== undefined ? Number(na) === Number(nb) : a === b
}

// Where the project keeps ai-scrum's files, from its profile; the defaults without a key.
export async function scrumPaths(r: Reader, root: string) {
  const profile = (await r.read(`${root}/.claude/ai-scrum.md`)) ?? ''
  const value = (key: string, fallback: string) => {
    const m = new RegExp(`^${key}:\\s*(\\S+)`, 'm').exec(profile)
    return `${root}/${(m?.[1] ?? fallback).replace(/\/+$/, '')}`
  }
  return {
    requirements: value('requirements-path', 'docs/requirements'),
    sprints: value('sprints-path', 'docs/sprints'),
    roadmap: value('roadmap-path', 'docs/ROADMAP.md'),
    architecture: value('architecture-path', 'docs/architecture'),
    // A profile from before the cards has no `asks-path`; ai-scrum then uses `docs/asks` too.
    asks: value('asks-path', 'docs/asks'),
    // The design prototypes; a profile without the key uses `docs/prototypes`.
    prototypes: value('prototypes-path', 'docs/prototypes'),
    // The ideas that reach the project (ai-scrum's intake); a profile without the key uses `docs/intake`.
    intake: value('intake-path', 'docs/intake'),
    // The friction notes the AI Scrum runs append (one file, not a folder); without the key `docs/friction.md`.
    friction: value('friction-path', 'docs/friction.md'),
    // The idea files of a project; no default, a project without the key has none (`none` is the same).
    ideas: ((): string | null => {
      const v = profileValue(profile, 'ideas-path')
      // Absolute or climbing out of the project: treated as unset, so the scan never reads outside it.
      if (v !== null && (/^([/\\]|[A-Za-z]:)/.test(v) || v.split(/[/\\]/).includes('..'))) return null
      return v === null || v === '' || v === 'none' ? null : `${root}/${v.replace(/\/+$/, '')}`
    })(),
  }
}

// --- The friction notes: one line each in an append-only file ---
const FRICTION_LINE =
  /^- (\d{4}-\d{2}-\d{2}) · \/(\S+) · (.+?) · (.+?) → (.+?)(?: · cause: (project|tech-rules|workflow))?\s*$/

// One note line as a pure function; null for anything else (head, prose, bad date, unknown cause).
export function parseFrictionLine(line: string): FrictionNote | null {
  const m = FRICTION_LINE.exec(line.trim())
  if (m === null || / · cause:/.test(m[5]!)) return null // a cause outside the three values
  // A calendar check, so `2026-13-45` is no note.
  const d = new Date(`${m[1]}T00:00:00Z`)
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== m[1]) return null
  return { date: m[1]!, command: m[2]!, ref: m[3]!, cost: m[4]!, avoid: m[5]!, cause: m[6] ?? null }
}

// --- The intake: ideas that reach a project, one small file each (ai-scrum's `intake/README.md`) ---

const FNV = (text: string) => {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0
  return h.toString(16).padStart(8, '0')
}

// One line, no frontmatter breakers: the parser cuts a value at ` #`, so a leading `#` is made
// full-width (`C#` stays); an empty value is a plain dash.
const oneLine = (text: string, max: number) =>
  text.replace(/\s+/g, ' ').trim().replace(/(^|\s)#/g, '$1\uFF03').slice(0, max).trim() || '-'

// What a bridge hands over for one idea: the id is the court's, the rest is the idea.
export type IntakeIdea = {
  id: string
  title: string
  text: string
  source: string
  created: string
  // The order the sender gave (1 first); no `rank` line without it.
  rank?: number
  // Where the card stands; no `column` line without it (reads as `bereit`).
  column?: 'konzept' | 'bereit'
}

// The file name and text of an idea's intake file, as a pure function. The name comes from the id
// alone (the same idea is always the same file, so a retry finds it instead of doubling) and is
// a safe slug: letters, digits and single dashes, so no id or title can add a path separator or
// `..`. An id that the slug changes gets a hash of the original, so two ids never share a file.
export function intakeFile(idea: IntakeIdea): { name: string; text: string } {
  const slug = idea.id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '')
  // Mixed case and Windows device names (`con`, `nul`, `com1`) are not plain either: they would
  // share a file with another id, or be no file on the dev PC.
  const plain = slug !== '' && slug === idea.id && slug !== 'readme' && !/^(con|prn|aux|nul|com\d|lpt\d)$/.test(slug)
  const name = `${plain ? slug : `${slug === '' || slug === 'readme' ? 'idea' : slug}-${FNV(idea.id)}`}.md`
  const created = /^\d{4}-\d{2}-\d{2}$/.test(idea.created.trim()) ? idea.created.trim() : oneLine(idea.created, 10)
  const body = idea.text.replace(/\r\n?/g, '\n').trim()
  return {
    name,
    text: [
      '---',
      `id: ${oneLine(idea.id, 80)}`,
      `title: ${oneLine(idea.title, 120)}`,
      'status: open',
      `source: ${oneLine(idea.source, 80)}`,
      `created: ${created}`,
      'story: none',
      ...(idea.column === undefined ? [] : [`column: ${idea.column}`]),
      ...(idea.rank !== undefined && Number.isInteger(idea.rank) && idea.rank >= 1 ? [`rank: ${idea.rank}`] : []),
      '---',
      '',
      body,
      '',
    ].join('\n'),
  }
}

// The intake text with only the frontmatter's `column:` line replaced, or one added right before
// the closing `---`; every other byte (line endings too) stays. No closed frontmatter: unchanged.
export function withIntakeColumn(text: string, column: 'konzept' | 'bereit'): string {
  const front = /^\uFEFF?---[ \t]*\r?\n[\s\S]*?^---[ \t]*\r?$/m.exec(text)
  if (front === null || front.index !== 0) return text
  const nl = text.includes('\r\n') ? '\r\n' : '\n'
  const line = /^(column:[ \t]*)[^\s#]*/m
  const head = line.test(front[0])
    ? front[0].replace(line, (_all, key: string) => `${key}${column}`)
    : front[0].replace(/---([ \t]*\r?)$/, (_all, tail: string) => `column: ${column}${nl}---${tail}`)
  return head + text.slice(front[0].length)
}

export type OrderColumn = 'bereit' | 'konzept' | 'offen'

// The text of ORDER.md: the header, ids without a column as the old plain numbered list, then
// one numbered section per column (numbers run on); a section without ids is left out.
export function orderText(entries: { id: string; column: OrderColumn | null }[]): string {
  let n = 0
  const list = (ids: string[]) => ids.map(id => `${++n}. ${id}`).join('\n')
  const sections: string[] = []
  const plain = entries.filter(e => e.column === null).map(e => e.id)
  if (plain.length > 0) sections.push(list(plain))
  for (const [heading, column] of [['Bereit', 'bereit'], ['Konzept', 'konzept'], ['Offen', 'offen']] as const) {
    const ids = entries.filter(e => e.column === column).map(e => e.id)
    if (ids.length > 0) sections.push(`## ${heading}\n\n${list(ids)}`)
  }
  return `# Order of the ideas\n\nWritten by the court (the Kingdom), do not edit: it is rewritten whenever the King changes the order.\nIdeas not named here come after these, by date.\n\n${sections.join('\n\n')}\n`
}

// ORDER.md back into entries in file order; a list line before any heading has no column.
export function parseOrder(text: string): { id: string; column: OrderColumn | null }[] {
  const out: { id: string; column: OrderColumn | null }[] = []
  let column: OrderColumn | null = null
  for (const l of lines(text)) {
    const heading = /^##[ \t]+(\S+)/.exec(l)
    if (heading !== null) {
      const word = (heading[1] ?? '').toLowerCase()
      column = word === 'bereit' || word === 'konzept' || word === 'offen' ? word : null
      continue
    }
    const id = /^\s*\d+\.[ \t]+(\S+)/.exec(l)?.[1]
    if (id !== undefined) out.push({ id, column })
  }
  return out
}

// One intake file. A string is a hint: what is wrong, so the file is skipped and the scan goes on.
export function parseIntake(path: string, text: string): IntakeItem | string {
  const fm = frontmatter(text)
  if (fm['id'] === undefined || fm['id'] === '') return `${path}: no frontmatter id`
  if (!fm['title']) return `${path}: no title`
  const status = fm['status']
  if (status !== 'open' && status !== 'taken' && status !== 'dropped') {
    return `${path}: status must be open, taken or dropped`
  }
  const column = (fm['column'] ?? 'bereit').toLowerCase()
  if (column !== 'konzept' && column !== 'bereit') return `${path}: column must be konzept or bereit`
  const all = lines(text)
  const end = all.findIndex((l, i) => i > 0 && l.trim() === '---')
  if (end < 0) return `${path}: the frontmatter is never closed`
  const rank = fm['rank'] === undefined || !/^\d+(\.\d+)?$/.test(fm['rank']) ? null : Number(fm['rank'])
  // An idea may be cut into several stories, `story: 612, 615`; `none` is no story.
  const storyIds = (fm['story'] ?? '')
    .replace(/[[\]]/g, '')
    .split(/[\s,]+/)
    .filter(id => id !== '' && id !== 'none')
  return {
    id: fm['id'],
    path,
    title: fm['title'],
    status,
    source: fm['source'] ?? '',
    created: fm['created'] || null,
    story: storyIds[0] ?? null,
    storyIds,
    stories: [],
    rank,
    column,
    text: all.slice(end + 1).join('\n').trim(),
  }
}

// The `## <name>` section of a plan result as its non-empty lines; a missing section or `none` is empty.
function planSection(all: string[], name: string): string[] {
  const start = all.findIndex(l => l.trim().toLowerCase() === `## ${name.toLowerCase()}`)
  if (start < 0) return []
  const out: string[] = []
  for (const l of all.slice(start + 1)) {
    if (/^#{1,2}\s/.test(l)) break
    if (l.trim() !== '') out.push(l.trim())
  }
  return out.length === 1 && /^(?:-\s+)?none$/i.test(out[0]!) ? [] : out
}

// One plan result file. A string is a hint, so the file is skipped and the scan goes on.
export function parsePlan(path: string, text: string): PlanResult | string {
  const fm = frontmatter(text)
  const all = lines(text)
  if (!fm['card']) return `${path}: no card`
  const source = fm['source']
  if (source !== 'intake' && source !== 'idea') return `${path}: source must be intake or idea`
  const choice = fm['choice']
  if (choice !== 'stories' && choice !== 'concept') return `${path}: choice must be stories or concept`
  const concept = fm['concept'] && fm['concept'].toLowerCase() !== 'none' ? fm['concept'] : null
  if (choice === 'concept' && concept === null) return `${path}: choice concept needs a concept path`
  const why = planSection(all, 'Why').join(' ')
  if (why === '') return `${path}: no why`
  const stories: PlanResult['stories'] = []
  for (const l of planSection(all, 'Stories')) {
    const m = /^-\s+(\d+)\s+·\s+(.+?)\s+·\s+(.+)$/.exec(l)
    if (m === null) return `${path}: malformed story line: ${l}`
    stories.push({ id: m[1]!, title: m[2]!, sentence: m[3]! })
  }
  const phases: PlanResult['phases'] = []
  for (const l of planSection(all, 'Phases')) {
    const m = /^-\s+(\d+)\s+·\s+(.+?)\s+·\s+(.+)$/.exec(l)
    if (m === null) return `${path}: malformed phase line: ${l}`
    phases.push({ number: Number(m[1]), title: m[2]!, text: m[3]! })
  }
  const assumptions = planSection(all, 'Assumptions').map(l => l.replace(/^-\s+/, ''))
  const questions = planSection(all, 'Open Questions').map(l => {
    const body = l.replace(/^-\s+/, '')
    const m = /^(.*?)\s*→\s*(A\d+)\s*$/.exec(body)
    return { text: m ? m[1]! : body, card: m ? m[2]! : null }
  })
  return {
    card: fm['card'],
    from: source,
    path,
    choice,
    why,
    concept,
    planned: fm['planned'] || null,
    stories,
    phases,
    assumptions,
    questions,
  }
}

// One idea file as a pure function. Frontmatter keys win; a file without them (a plain note with a
// `# Idea: ...` heading and a `State:` line) gets title, summary and date from its text.
export function parseIdea(name: string, text: string): Omit<Idea, 'stories' | 'column'> & { storyIds: string[] } {
  const fm = frontmatter(text)
  const all = lines(text)
  const closed = all[0]?.trim() === '---' ? all.findIndex((l, i) => i > 0 && l.trim() === '---') : -1
  const body = closed < 0 ? all : all.slice(closed + 1)
  const heading = body.find(l => /^#\s/.test(l))?.replace(/^#\s+/, '').replace(/^Idea:\s*/i, '').trim()
  const firstParagraph = (): string => {
    const para: string[] = []
    for (const l of body) {
      const t = l.trim()
      if (t === '') {
        if (para.length > 0) break
        continue
      }
      if (/^#/.test(t) || /^State:/i.test(t)) {
        if (para.length > 0) break
        continue
      }
      para.push(t)
    }
    return para.join(' ').replace(/\s+/g, ' ')
  }
  const id = name.replace(/\.md$/i, '')
  return {
    id,
    title: fm['title'] || heading || id,
    summary: fm['summary'] || firstParagraph(),
    date: fm['created'] || /\b\d{4}-\d{2}-\d{2}\b/.exec(all.slice(0, 10).join('\n'))?.[0] || null,
    storyIds: (fm['stories'] ?? '')
      .replace(/[[\]]/g, '')
      .split(/[\s,]+/)
      .filter(x => x !== '' && x !== 'none'),
    intake: fm['intake'] || null,
  }
}

// `042` and `42` name the same story: a card's `story:` is typed by an agent.
const sameStory = (a: string, b: string) =>
  a === b || (/^\d+$/.test(a) && /^\d+$/.test(b) && Number(a) === Number(b))

export async function scan(r: Reader, root: string, now: number): Promise<Snapshot> {
  const paths = await scrumPaths(r, root)
  const roadmapText = await r.read(paths.roadmap)
  const roadmap = roadmapText === null ? null : parseRoadmap(roadmapText)

  const sprints: Sprint[] = []
  const sprintDirs = await r.list(paths.sprints)
  for (const dir of sprintDirs.filter(d => d.isDir && /^S\d+$/.test(d.name))) {
    const text = await r.read(`${paths.sprints}/${dir.name}/sprint.md`)
    if (text === null) continue
    const status = frontmatter(text)['status'] ?? ''
    const progress = status === 'done' ? null : await r.read(`${paths.sprints}/${dir.name}/progress.md`)
    const trailAt =
      progress === null
        ? null
        : ((await r.list(`${paths.sprints}/${dir.name}`)).find(f => f.name === 'progress.md')?.mtimeMs ?? null)
    sprints.push(parseSprint(dir.name, text, lastLine(progress), progress, trailAt))
  }
  sprints.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
  const doneSprintDirs = (await r.list(`${paths.sprints}/done`)).filter(d => d.isDir)
  const doneSprints = doneSprintDirs.length

  const stories: Story[] = []
  const storyFiles = await r.list(paths.requirements)
  for (const file of storyFiles.filter(f => !f.isDir && /^\d+.*\.md$/.test(f.name))) {
    const text = await r.read(`${paths.requirements}/${file.name}`)
    if (text !== null) stories.push(parseStory(file.name, text))
  }
  stories.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
  const doneStoryFiles = (await r.list(`${paths.requirements}/done`)).filter(
    f => !f.isDir && /^\d+.*\.md$/.test(f.name),
  )
  // A finished story whose file was cleaned up still has its line in the index.
  const doneIndexText = await r.read(`${paths.requirements}/done/INDEX.md`)
  const doneLines = parseDoneIndex(doneIndexText)
  const doneFileIds = doneStoryFiles.map(f => /^\d+/.exec(f.name)?.[0] ?? '')
  const doneStories =
    doneStoryFiles.length +
    new Set(doneLines.filter(s => !doneFileIds.some(id => sameStory(id, s.id))).map(s => Number(s.id))).size

  // The cards: what waits on the user, one file each. A closed card is in `done/`; one a command
  // closed and did not move counts with them.
  const cards: Card[] = []
  const cardFiles = (await r.list(paths.asks)).filter(f => !f.isDir && CARD_FILE.test(f.name))
  for (const file of cardFiles) {
    const text = await r.read(`${paths.asks}/${file.name}`)
    const card = text === null ? null : parseCard(`${paths.asks.slice(root.length + 1)}/${file.name}`, text)
    if (card !== null) cards.push(card)
  }
  cards.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
  const closedCards =
    (await r.list(`${paths.asks}/done`)).filter(f => !f.isDir && CARD_FILE.test(f.name)).length +
    (cardFiles.length - cards.length)
  // The intake: ideas that reached the project. A malformed file is skipped with a hint.
  const intake: IntakeItem[] = []
  const intakeSkipped: string[] = []
  const intakeFolder = paths.intake.slice(root.length + 1)
  const intakeEntries = await r.list(paths.intake)
  // The README is what `/ai-scrum:setup` writes when it makes the folder: its presence says this
  // project's ai-scrum knows the intake, so a bridge may put an idea there.
  const intakeKnown = intakeEntries.some(f => !f.isDir && f.name.toLowerCase() === 'readme.md')
  for (const file of intakeEntries.filter(f => !f.isDir && INTAKE_FILE.test(f.name))) {
    const rel = `${intakeFolder}/${file.name}`
    const text = await r.read(`${paths.intake}/${file.name}`)
    if (text === null) continue
    const item = parseIntake(rel, text)
    if (typeof item === 'string') intakeSkipped.push(item)
    else intake.push(item)
  }
  // The court's order first (lower rank first), what has none after it, then by id.
  intake.sort(
    (a, b) =>
      (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.id.localeCompare(b.id, undefined, { numeric: true }),
  )
  // The plan results the court's /work writes into `<intake>/plans/`; a malformed file is skipped with a hint.
  const plans: PlanResult[] = []
  const plansSkipped: string[] = []
  for (const file of (await r.list(`${paths.intake}/plans`)).filter(f => !f.isDir && PLAN_FILE.test(f.name))) {
    const text = await r.read(`${paths.intake}/plans/${file.name}`)
    if (text === null) continue
    const plan = parsePlan(`${intakeFolder}/plans/${file.name}`, text)
    if (typeof plan === 'string') plansSkipped.push(plan)
    else plans.push(plan)
  }
  plans.sort((a, b) => (b.planned ?? '').localeCompare(a.planned ?? '') || a.card.localeCompare(b.card, undefined, { numeric: true }))
  // The friction notes: the file is append-only, so the last matching lines are the newest.
  // Lines inside a code fence are examples (the template's head has one), never notes.
  let fenced = false
  const frictionNotes = ((await r.read(paths.friction)) ?? '')
    .split(/\r?\n/)
    .map(line => {
      if (line.trim().startsWith('```')) fenced = !fenced
      return fenced ? null : parseFrictionLine(line)
    })
    .filter((n): n is FrictionNote => n !== null)
  const friction = { count: frictionNotes.length, recent: frictionNotes.slice(-5).reverse() }
  // A card names its story by id only; the title is the story file's, in `done/` for a
  // manual check that outlived its story.
  const storyTitles = new Map<string, string | null>()
  for (const card of cards) {
    const id = card.story
    if (id === null) continue
    if (!storyTitles.has(id)) {
      const open = stories.find(s => sameStory(s.id, id))
      const done = doneStoryFiles.find(f => sameStory(/^\d+/.exec(f.name)?.[0] ?? '', id))
      const text = open !== undefined || done === undefined ? null : await r.read(`${paths.requirements}/done/${done.name}`)
      const filed = done === undefined || text === null ? null : parseStory(done.name, text).title
      storyTitles.set(id, open?.title ?? filed ?? doneLines.find(s => sameStory(s.id, id))?.title ?? null)
    }
    card.storyTitle = storyTitles.get(id) ?? null
  }

  // What became of each idea's stories. A story lives in one of three places: an open file, a
  // file in `done/`, or only its `done/INDEX.md` line once the file was cleaned up; a file in
  // `done/` is done whatever its frontmatter still says.
  const idOf = (name: string) => /^\d+/.exec(name)?.[0] ?? ''
  // Newest first: a story carried over is named by the later sprint too.
  const openSprintsNewest = [...sprints].reverse()
  const doneSprintsNewest = doneSprintDirs
    .filter(d => /^S\d+$/.test(d.name))
    .map(d => d.name)
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
  const doneSprintLists = new Map<string, SprintStory[]>()
  // A done story without a sprint slot: the sprint whose list names it, the open folder's first,
  // then the done ones newest first, read only until one names it.
  const sprintNaming = async (id: string): Promise<string | null> => {
    const open = openSprintsNewest.find(sp => sp.stories.some(st => sameStory(st.id, id)))
    if (open !== undefined) return open.id
    for (const name of doneSprintsNewest) {
      let list = doneSprintLists.get(name)
      if (list === undefined) {
        const text = await r.read(`${paths.sprints}/done/${name}/sprint.md`)
        list = text === null ? [] : parseSprint(name, text, null).stories
        doneSprintLists.set(name, list)
      }
      if (list.some(st => sameStory(st.id, id))) return name
    }
    return null
  }
  // The day a done sprint ended; null for a running sprint or one in neither folder.
  const doneOnBySprint = new Map<string, string | null>()
  const sprintDoneDay = async (sprint: string): Promise<string | null> => {
    const open = sprints.find(sp => sameSprint(sp.id, sprint))
    const done = doneSprintsNewest.find(name => sameSprint(name, sprint))
    const folder = open !== undefined ? `${paths.sprints}/${open.id}` : done !== undefined ? `${paths.sprints}/done/${done}` : null
    if (folder === null || (open !== undefined && open.status !== 'done')) return null
    if (!doneOnBySprint.has(folder)) doneOnBySprint.set(folder, sprintDoneOn((await r.read(`${folder}/progress.md`)) ?? ''))
    return doneOnBySprint.get(folder) ?? null
  }
  const intakeStory = async (id: string): Promise<IntakeStory> => {
    const withDay = async (found: Omit<IntakeStory, 'doneOn'>): Promise<IntakeStory> => ({
      ...found,
      doneOn: found.status === 'done' && found.sprint !== null ? await sprintDoneDay(found.sprint) : null,
    })
    const open = stories.find(s => sameStory(s.id, id))
    if (open !== undefined) {
      const sprint = openSprintsNewest.find(sp => sp.stories.some(st => sameStory(st.id, id)))?.id ?? null
      return withDay({ id: open.id, title: open.title, status: open.status, sprint })
    }
    const file = doneStoryFiles.find(f => sameStory(idOf(f.name), id))
    // A story done twice has two index lines; the later one is its last finish.
    const line = doneLines.filter(l => sameStory(l.id, id)).pop()
    if (file === undefined && line === undefined) return { id, title: id, status: 'unknown', sprint: null, doneOn: null }
    const text = file === undefined ? null : await r.read(`${paths.requirements}/done/${file.name}`)
    const filed = file === undefined || text === null ? null : parseStory(file.name, text)
    return withDay({
      id: filed?.id ?? line?.id ?? id,
      title: filed?.title ?? line?.title ?? id,
      status: 'done',
      sprint: line?.sprint ?? (await sprintNaming(id)),
    })
  }
  for (const item of intake) {
    for (const id of item.storyIds) item.stories.push(await intakeStory(id))
  }

  // The idea files: same story lookup as an intake item's; one that cannot be read is named, not lost.
  const ideas: Idea[] = []
  const ideasSkipped: string[] = []
  if (paths.ideas !== null) {
    const order = new Map(parseOrder((await r.read(`${paths.ideas}/ORDER.md`)) ?? '').map(e => [e.id, e.column]))
    for (const file of (await r.list(paths.ideas)).filter(f => !f.isDir && IDEA_FILE.test(f.name))) {
      // The bridge contract takes lower-case ids only; a file named otherwise is named, not reported as an idea.
      const text = IDEA_ID.test(file.name.replace(/\.md$/i, '')) ? await r.read(`${paths.ideas}/${file.name}`) : null
      if (text === null) {
        ideasSkipped.push(file.name)
        continue
      }
      const { storyIds, ...idea } = parseIdea(file.name, text)
      const found: IntakeStory[] = []
      for (const id of storyIds) found.push(await intakeStory(id))
      ideas.push({ ...idea, stories: found, column: order.get(idea.id) ?? null })
    }
    ideas.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
  }

  const profile = await r.read(`${root}/.claude/ai-scrum.md`)
  const branching = profile === null ? null : parseBranching(profile, await localBranches(r, root))
  // The project's last release, from its user-facing changelog; `none` keeps none.
  const changelogPath = profileValue(profile ?? '', 'changelog-path') || 'CHANGELOG.md'
  const changelogStyle = profileValue(profile ?? '', 'changelog-style')
  const changelogText = changelogPath === 'none' ? null : await r.read(`${root}/${changelogPath.replace(/^\.?\/+/, '')}`)
  const lastRelease =
    changelogText === null
      ? null
      : await releaseClock(
          r,
          root,
          parseLastRelease(
            changelogText,
            changelogStyle,
            changelogStyle === 'version-section' ? await localRefs(r, root, 'tags') : [],
          ),
        )

  // Phase 4 runs after the review commit has moved the sprint to done/ and set it done, so
  // its state is in `.git/ai-scrum/`, not in the sprint's progress.md.
  const release = parseReleaseTrail(await r.read(`${root}/.git/ai-scrum/trail.md`))
  const record = parseReleaseRecord(await r.read(`${root}/.git/ai-scrum/release-checks.jsonl`))
  let releasing: Sprint | null = null
  const releaseSprint = release?.isRunning === true ? release.sprint : null
  if (releaseSprint !== null && !sprints.some(s => s.id === releaseSprint && s.status === 'in-progress')) {
    const text =
      (await r.read(`${paths.sprints}/done/${releaseSprint}/sprint.md`)) ??
      (await r.read(`${paths.sprints}/${releaseSprint}/sprint.md`))
    if (text !== null) {
      const done = parseSprint(releaseSprint, text, null)
      releasing = {
        ...done,
        flow: { ...done.flow, phase: 'release', step: release?.step ?? null, stepAt: release?.startedAt ?? null },
      }
    }
  }

  const launch: Record<string, Launch> = {}
  for (const name of COMMANDS) {
    const fm = frontmatter((await r.read(`${root}/.claude/commands/${name}.md`)) ?? '')
    launch[name] = { model: fm['model'] ?? null, effort: fm['effort'] ?? null }
  }
  const skill = await r.read(`${root}/${ARCHITECT_SKILL}`)
  const skillFm = frontmatter(skill ?? '')
  launch['solution-architect'] = { model: skillFm['model'] ?? null, effort: skillFm['effort'] ?? null }

  // Tech debt: the roadmap's list, and the open stories written as `kind: debt`.
  const stageProfile = parseStageProfile(profile ?? '')
  const debtStories = stories.filter(s => s.kind === 'debt' && s.status !== 'done').map(s => s.id)

  // The solution-architect review: stories done since the newest one, by the INDEX count it noted.
  const doneIndex = indexCount(doneIndexText)
  const reviews = (await r.list(paths.architecture))
    .filter(f => !f.isDir && REVIEW_FILE.test(f.name))
    .map(f => f.name)
    .sort()
  const newest = reviews[reviews.length - 1]
  const review = newest === undefined ? null : frontmatter((await r.read(`${paths.architecture}/${newest}`)) ?? '')
  const doneAtReview = parseInt(review?.['stories-done'] ?? '', 10)

  // A sprint from before the trail rules, already past its refine round:
  // the first unticked story is the one being built.
  for (const sprint of sprints) {
    const isRefined = sprint.stories.every(st => stories.find(s => s.id === st.id)?.status !== 'draft')
    if (sprint.flow.phase === 'clarify' && sprint.lastTrail === null && sprint.stories.length > 0 && isRefined) {
      sprint.flow = { ...sprint.flow, phase: 'build', focus: sprint.stories.find(st => !st.isDone)?.id ?? null }
    }
  }

  const checks = await versions(r, root)
  const hasLock = checks.some(c => c.plugin === 'ai-scrum' && c.inProject !== null)

  return {
    root,
    hasScrum: hasLock || roadmapText !== null || sprintDirs.length > 0,
    versions: checks,
    phase: roadmap?.phase ?? null,
    stage: {
      name: stageProfile.stage,
      isDefault: stageProfile.isDefault,
      signals: roadmap?.signals ?? [],
      advice: roadmap?.advice ?? [],
    },
    milestones: roadmap?.milestones ?? [],
    sprints,
    doneSprints,
    stories,
    doneStories,
    openTopics: roadmap?.openTopics ?? [],
    cards,
    closedCards,
    intake,
    intakeSkipped,
    intakeFolder,
    intakeKnown,
    plans,
    plansSkipped,
    asksFolder: paths.asks.slice(root.length + 1),
    ideasFolder: paths.ideas === null ? null : paths.ideas.slice(root.length + 1),
    ideas,
    ideasSkipped,
    friction,
    techDebt: {
      count: (roadmap?.debtItems ?? 0) + debtStories.length,
      limit: stageProfile.debtLimit,
      roadmapItems: roadmap?.debtItems ?? 0,
      stories: debtStories,
    },
    architect: {
      every: stageProfile.architectEvery,
      since: Math.max(0, doneIndex - (Number.isNaN(doneAtReview) ? 0 : doneAtReview)),
      lastReview: newest === undefined ? null : review?.['date'] || (REVIEW_FILE.exec(newest)?.[1] ?? null),
      hasSkill: skill !== null,
    },
    launch,
    branching,
    releaseProfile: profile === null ? null : parseReleaseProfile(profile),
    releasing,
    release,
    record,
    lastRelease,
    readAt: now,
  }
}

// --- What the views derive from a snapshot ---

export type UpdateHint = { plugin: ScrumPlugin; text: string; command: string | null }

// Two kinds: the plugin itself is behind the marketplace (only the person can
// run /plugin), or the project's copy is behind the installed plugin (setup
// brings it up, so it gets a button).
export function updateHints(snap: Snapshot): UpdateHint[] {
  const hints: UpdateHint[] = []
  for (const v of snap.versions) {
    if (v.installed !== null && v.latest !== null && compareVersions(v.latest, v.installed) > 0) {
      hints.push({
        plugin: v.plugin,
        text: `${v.plugin} ${v.installed} -> ${v.latest} available: /plugin update, then /reload-plugins`,
        command: null,
      })
    }
    if (v.inProject !== null && v.installed !== null && compareVersions(v.installed, v.inProject) > 0) {
      hints.push({
        plugin: v.plugin,
        text: `${v.plugin} in this project is ${v.inProject}, plugin is ${v.installed}`,
        command: `/${v.plugin}:setup`,
      })
    }
    if (v.plugin === 'ai-scrum' && v.inProject === null && v.installed !== null && snap.hasScrum) {
      hints.push({ plugin: v.plugin, text: 'ai-scrum docs found but no lock file', command: '/ai-scrum:setup' })
    }
  }
  return hints
}

export const isRunning = (status: string) => /in.progress|▶/i.test(status)
export const isDone = (status: string) => /\b(done|accepted)\b|✔|✓/i.test(status)

// The sprint the cockpit follows: a running one, else a finished one still in its phase 4,
// else the next planned one.
export const activeSprint = (snap: Snapshot) =>
  snap.sprints.find(s => s.status === 'in-progress') ??
  snap.releasing ??
  snap.sprints.find(s => s.status === 'planned') ??
  null

// A running sprint names the milestone best: the roadmap row is often only
// updated at the sprint's end.
export function currentMilestone(snap: Snapshot): Milestone | null {
  const running = snap.sprints.find(s => s.status === 'in-progress')
  const ofSprint =
    running === undefined
      ? undefined
      : snap.milestones.find(
          m => m.sprints.includes(running.id) || running.milestone.startsWith(`${m.id} `) || running.milestone === m.id,
        )
  return (
    ofSprint ??
    snap.milestones.find(m => isRunning(m.status)) ??
    snap.milestones.find(m => !isDone(m.status)) ??
    null
  )
}

// Milestones the roadmap lists as not done that no sprint covers yet.
export const unplannedMilestones = (snap: Snapshot) =>
  snap.milestones.filter(m => !isDone(m.status) && !isRunning(m.status) && m.sprints.length === 0)

// Open stories no sprint that is not done lists.
export function unplannedStories(snap: Snapshot): Story[] {
  const planned = new Set(
    snap.sprints.filter(s => s.status !== 'done').flatMap(s => s.stories.map(st => st.id)),
  )
  return snap.stories.filter(s => s.status !== 'done' && !planned.has(s.id))
}

// The command that moves a story on, by its status.
export function storyCommand(story: Story): { label: string; command: string; name: string } {
  if (story.status === 'draft') return { label: 'Refine', command: `/refine ${story.id}`, name: 'refine' }
  return { label: story.status === 'in-progress' ? 'Resume' : 'Build', command: `/build ${story.id}`, name: 'build' }
}

// The refine round's stories, split into refined and still refining; a story
// already moved to done/ counts as refined.
export function refineProgress(snap: Snapshot, sprint: Sprint) {
  const ids = sprint.flow.refineIds.length > 0 ? sprint.flow.refineIds : sprint.stories.map(s => s.id)
  const status = new Map(snap.stories.map(s => [s.id, s.status] as const))
  const refined = ids.filter(id => (status.get(id) ?? 'done') !== 'draft')
  return { ids, refined, open: ids.filter(id => !refined.includes(id)) }
}

// The cards that still wait on the user: an answered one waits on the next command.
export const openCards = (snap: Snapshot) => snap.cards.filter(c => c.status === 'open')

// The story ids an agent could be working on: the open sprints' and the open stories.
export const knownStoryIds = (snap: Snapshot | null) =>
  snap === null
    ? []
    : [...snap.sprints.flatMap(s => s.stories.map(st => st.id)), ...snap.stories.map(s => s.id)]

// The first known story id that `text` names as a number of its own.
export function storyIdIn(text: string, ids: string[]): string | null {
  return (text.match(/\d+/g) ?? []).find(n => ids.includes(n)) ?? null
}

// The two thresholds the profile's `## Stage` sets: tech debt at its limit (0 = no limit), and
// a solution-architect review due (every 0 = off).
export const isDebtDue = (snap: Snapshot) => snap.techDebt.limit > 0 && snap.techDebt.count >= snap.techDebt.limit
export const isArchitectDue = (snap: Snapshot) =>
  snap.architect.every > 0 && snap.architect.since >= snap.architect.every

export const launchLabel = (snap: Snapshot, name: string) => {
  const l = snap.launch[name]
  if (l === undefined || l.model === null) return ''
  return l.effort === null ? l.model : `${l.model}/${l.effort}`
}

// --- A story in full, the prototypes, and what the project's ai-scrum files weigh ---

const STORY_FILE = /^\d+.*\.md$/

const SECTION_KEYS: [RegExp, StorySectionKey][] = [
  [/^Requirement/i, 'requirement'],
  [/^Acceptance Criteria/i, 'criteria'],
  [/^Open Questions/i, 'questions'],
  [/^Decisions/i, 'decisions'],
  [/^Plan\b/i, 'plan'],
  [/^Deliverables/i, 'deliverables'],
  [/^Model Hints/i, 'hints'],
  // Stories from before the test mapping carry `Test Plan (manual acceptance)` in its place.
  [/^(Acceptance Tests|Test Plan)/i, 'tests'],
  [/^Done\b/i, 'done'],
]

const sectionKey = (title: string): StorySectionKey => SECTION_KEYS.find(([re]) => re.test(title))?.[1] ?? 'other'

const STORY_ITEM = /^(\s*)(?:[-*+]|(\d+)[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/
// `Change type: feat`, `Verification (narrow gate): …`: a line of its own although no empty
// line sets it apart.
const KEY_LINE = /^[A-Z][\w ()/-]{0,28}:(\s|$)/

// The label an item starts with: `**AC1** — text`, `AC1 → test`, `**D1 — title.** more`.
function labelled(text: string): { label: string | null; text: string } {
  const alone = /^\*\*((?:AC|D)\d+)\*\*\s*(?:->|[—–:→-])?\s*/.exec(text)
  if (alone !== null) return { label: alone[1] ?? null, text: text.slice(alone[0].length) }
  const led = /^(\*\*)?((?:AC|D)\d+)\s*(?:->|[—–:→]|-(?=\s))\s*/.exec(text)
  if (led === null) return { label: null, text }
  // The bold that opened before the label closes after the title: it stays around the title.
  return { label: led[2] ?? null, text: `${led[1] ?? ''}${text.slice(led[0].length)}` }
}

// A section's text as blocks for a reader: paragraphs (hard-wrapped lines joined), list items
// with their nesting, box and label, code blocks and tables as written, `###` lines. Comments
// and the template's placeholders (`<Leave empty. …>`, also over several lines) are dropped.
export function storyBlocks(body: string[]): StoryBlock[] {
  const out: StoryBlock[] = []
  const plain = (kind: StoryBlock['kind'], text: string): StoryBlock => ({
    kind,
    text,
    depth: 0,
    isChecked: null,
    label: null,
    isOrdered: false,
  })
  // The paragraph or item a hard-wrapped line continues.
  let open: StoryBlock | null = null
  // The open item is a paragraph that names a deliverable or a criterion (`**D1 — title.**`):
  // the `Key: value` lines right under it are its points.
  let isTitled = false
  let fence: string[] | null = null
  let rows: string[] | null = null
  // Inside a comment or a placeholder: what ends it.
  let skipTo: '-->' | '>' | null = null
  let indents: number[] = []
  for (const raw of body) {
    const l = raw.trim()
    if (fence !== null) {
      if (l.startsWith('```')) {
        out.push(plain('code', fence.join('\n')))
        fence = null
      } else fence.push(raw.replace(/\s+$/, ''))
      continue
    }
    if (skipTo !== null) {
      if (skipTo === '>' ? l.endsWith('>') : l.includes(skipTo)) skipTo = null
      continue
    }
    if (l.startsWith('|')) {
      open = null
      rows = [...(rows ?? []), l]
      continue
    }
    if (rows !== null) {
      out.push(plain('code', rows.join('\n')))
      rows = null
    }
    if (l.startsWith('<!--')) {
      open = null
      if (!l.includes('-->')) skipTo = '-->'
      continue
    }
    if (open === null && /^<[A-Za-z]/.test(l)) {
      if (!l.endsWith('>')) skipTo = '>'
      continue
    }
    if (l.startsWith('```')) {
      open = null
      fence = []
      continue
    }
    if (l === '') {
      open = null
      isTitled = false
      continue
    }
    const heading = /^#{3,}\s+(.*)$/.exec(l)
    if (heading !== null) {
      open = null
      isTitled = false
      indents = []
      out.push(plain('heading', heading[1] ?? ''))
      continue
    }
    const item = STORY_ITEM.exec(raw)
    if (item !== null) {
      isTitled = false
      const indent = (item[1] ?? '').replace(/\t/g, '    ').length
      while (indents.length > 0 && (indents[indents.length - 1] ?? 0) >= indent) indents.pop()
      const depth = Math.min(indents.length, 3)
      indents.push(indent)
      const { label, text } = labelled((item[4] ?? '').trim())
      // An unfilled template line: `- [ ] D1 — <smallest useful …>`, `- [ ] **AC2** — ...`.
      if (text.startsWith('<') || text === '...' || text === '…') {
        open = null
        if (text.startsWith('<') && !text.endsWith('>')) skipTo = '>'
        continue
      }
      open = {
        kind: 'item',
        text,
        depth,
        isChecked: item[3] === undefined ? null : item[3] !== ' ',
        label,
        isOrdered: item[2] !== undefined,
      }
      out.push(open)
      continue
    }
    const isKeyLine = raw === l && KEY_LINE.test(l)
    if (open !== null && !isKeyLine) {
      open.text += ` ${l}`
      continue
    }
    if (open !== null && isTitled) {
      open = { ...plain('item', l), depth: 1 }
      out.push(open)
      continue
    }
    indents = []
    // A paragraph that opens with a bold label is the deliverable or criterion itself.
    const titled: ReturnType<typeof labelled> | null = open === null && l.startsWith('**') ? labelled(l) : null
    isTitled = titled !== null && titled.label !== null
    open = titled !== null && titled.label !== null ? { ...plain('item', titled.text), label: titled.label } : plain('text', l)
    out.push(open)
  }
  if (fence !== null) out.push(plain('code', fence.join('\n')))
  if (rows !== null) out.push(plain('code', rows.join('\n')))
  return out
}

// A markdown file's `## ` sections as blocks, in file order, the frontmatter and the `# ` title
// left out. What stands before the first `## ` is a section without a title. A section that
// says nothing (empty, or only the template's placeholder) is left out.
export function markdownSections(text: string): StorySection[] {
  const all = lines(text)
  const end = all[0]?.trim() === '---' ? all.findIndex((l, i) => i > 0 && l.trim() === '---') : -1
  const raw: { title: string; body: string[] }[] = [{ title: '', body: [] }]
  let isFenced = false
  for (const l of all.slice(end + 1)) {
    if (/^\s*```/.test(l)) isFenced = !isFenced
    if (!isFenced && /^##\s/.test(l)) raw.push({ title: l.replace(/^##\s+/, '').trim(), body: [] })
    else if (isFenced || !/^#\s/.test(l)) raw[raw.length - 1]?.body.push(l)
  }
  return raw
    .map(s => ({ key: s.title === '' ? ('other' as const) : sectionKey(s.title), title: s.title, blocks: storyBlocks(s.body) }))
    .filter(s => s.blocks.length > 0)
}

// One story file as a reader wants it: the frontmatter, every `## ` section as blocks, and the
// counts of its criteria and deliverables. `path` is the file from the project root. The
// prototypes and the `done/INDEX.md` line are `scanStory`'s to add.
export function parseStoryDetail(path: string, text: string): StoryDetail {
  const fileName = path.slice(path.lastIndexOf('/') + 1)
  const fm = frontmatter(text)
  const sections = markdownSections(text)
  const top = (key: StorySectionKey) =>
    sections.filter(s => s.key === key).flatMap(s => s.blocks).filter(b => b.kind === 'item' && b.depth === 0)
  // Only what has a box can be counted as done or open; a story that lists its deliverables
  // without boxes has no figure.
  const criteria = top('criteria').filter(b => b.isChecked !== null)
  const deliverables = top('deliverables').filter(b => b.isChecked !== null)
  const doneTexts = sections
    .filter(s => s.key === 'done')
    .flatMap(s => s.blocks)
    .map(b => b.text.replace(/[`*]/g, '').trim())
  const fact = (re: RegExp) => {
    for (const t of doneTexts) {
      const m = re.exec(t)
      if (m?.[1] !== undefined && m[1].trim() !== '') return m[1].trim()
    }
    return null
  }
  return {
    id: fm['id'] || (/^(\d+)/.exec(fileName)?.[1] ?? fileName),
    title: fm['title'] || fileName.replace(/\.md$/, ''),
    status: fm['status'] || 'draft',
    kind: fm['kind'] || 'feature',
    created: fm['created'] && !fm['created'].includes('<') ? fm['created'] : null,
    path,
    isFiled: false,
    sprint: null,
    result: null,
    criteriaDone: criteria.filter(b => b.isChecked === true).length,
    criteriaTotal: criteria.length,
    deliverablesDone: deliverables.filter(b => b.isChecked === true).length,
    deliverablesTotal: deliverables.length,
    changeType: fact(/^Change type:\s*([a-z]+)\s*$/i),
    commit: fact(/^Commit(?: message)?:\s*(.+)$/i),
    sections,
    prototypes: [],
  }
}

// The lines of `<requirements>/done/INDEX.md`, oldest first as written.
export function parseDoneIndex(text: string | null): DoneStory[] {
  const out: DoneStory[] = []
  // A long line is wrapped: what follows it indented is still that story's line.
  const joined: string[] = []
  for (const l of lines(text ?? '')) {
    if (/^- \d+/.test(l)) joined.push(l.trimEnd())
    else if (/^\s+\S/.test(l) && joined.length > 0 && joined[joined.length - 1] !== '') joined[joined.length - 1] += ` ${l.trim()}`
    else joined.push('')
  }
  for (const l of joined) {
    const m = /^- (\d+)\s*(?:[—–-]\s*)?(.*)$/.exec(l)
    if (m?.[1] === undefined) continue
    // The parts are set apart by `·`; an index written with dashes throughout is read too.
    const dashed = (m[2] ?? '').includes('·') ? null : /^(.*?)\s+[—–-]\s+(S\d+|[—–-])\s+[—–-]\s+(.*)$/.exec(m[2] ?? '')
    const [title = '', slot = '', ...rest] = dashed !== null ? dashed.slice(1) : (m[2] ?? '').split(/\s+·\s+/)
    // The second part is the sprint or a dash; a line without one goes on with the result.
    const hasSlot = /^(S\d+|[—–-])$/.test(slot.trim())
    out.push({
      id: m[1],
      title: stripLinks(title).trim(),
      sprint: /^S\d+$/.test(slot.trim()) ? slot.trim() : null,
      result: stripLinks((hasSlot ? rest : [slot, ...rest]).join(' · ')).trim(),
    })
  }
  return out
}

// The finished stories, newest first: the lines of `done/INDEX.md` (a line repeated for the
// same id counts once), and the files in `done/` the index has no line for - one it does not
// list, or a second file under an id (their title is the file name's slug).
export async function scanDoneStories(r: Reader, root: string): Promise<FiledStory[]> {
  const paths = await scrumPaths(r, root)
  const files = (await r.list(`${paths.requirements}/done`)).filter(f => !f.isDir && STORY_FILE.test(f.name))
  const idOf = (name: string) => /^\d+/.exec(name)?.[0] ?? ''
  const out: FiledStory[] = []
  for (const line of parseDoneIndex(await r.read(`${paths.requirements}/done/INDEX.md`))) {
    if (!out.some(s => sameStory(s.id, line.id))) out.push({ ...line, hasFile: false })
  }
  const listed = out.length
  for (const file of files) {
    const id = idOf(file.name)
    const line = out.slice(0, listed).find(s => sameStory(s.id, id))
    if (line !== undefined && !line.hasFile) {
      line.hasFile = true
      continue
    }
    const slug = file.name.replace(/^\d+-?/, '').replace(/\.md$/, '').replace(/-/g, ' ')
    out.push({ id, title: slug || file.name, sprint: null, result: '', hasFile: true })
  }
  return out.sort((a, b) => Number(b.id) - Number(a.id))
}

const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const bareName = (name: string) => name.replace(/\.(html?|md)$/i, '')

// The prototypes a story names, as lower-case ids: its `prototypes:` line (names under the
// prototypes folder, or paths from the project root), and every path into that folder in its
// text. `folder` is the prototypes folder from the project root.
export function storyPrototypeRefs(text: string, folder: string): string[] {
  const name = folder.replace(/\/+$/, '').split('/').pop() ?? ''
  if (name === '') return []
  const out = new Set<string>()
  const add = (ref: string) => {
    const id = bareName(ref.replace(/^\.?\/+/, '').split('/')[0] ?? '').toLowerCase()
    if (id !== '' && id !== 'none') out.add(id)
  }
  for (const ref of (frontmatter(text)['prototypes'] ?? '').replace(/[[\]"']/g, '').split(/[\s,]+/)) {
    const at = ref.lastIndexOf(`${name}/`)
    add(at < 0 ? ref : ref.slice(at + name.length + 1))
  }
  for (const m of text.matchAll(new RegExp(`(?:^|[\\s/(\\[\`'"])${escapeRe(name)}/([\\w.-]+)`, 'gm'))) add(m[1] ?? '')
  return [...out]
}

// A page's `<title>`, null without one.
export const pageTitle = (html: string) =>
  /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1]?.replace(/\s+/g, ' ').trim() || null

const PROTOTYPE_RECORDS = ['readme.md', 'prototype.md', 'index.md']

const isPage = (name: string) => /\.html?$/i.test(name)

// `index.html` first, then by name.
const pageOrder = (a: string, b: string) =>
  Number(!/^index\.html?$/i.test(a)) - Number(!/^index\.html?$/i.test(b)) || a.localeCompare(b, undefined, { numeric: true })

function prototypeRecord(text: string | null) {
  const fm = frontmatter(text ?? '')
  const heading = (lines(text ?? '').find(l => /^#\s/.test(l)) ?? '').replace(/^#\s+/, '').trim()
  return { title: fm['title'] || heading, status: fm['status'] || null, stories: (fm['stories'] ?? '').match(/\d+/g) ?? [] }
}

// The design prototypes of the prototypes folder (the profile's `prototypes-path`,
// `docs/prototypes` without the key). A folder with pages or a record is one prototype, a page
// directly in the folder is one, and so is a markdown file with frontmatter that has no pages
// (a prototype built elsewhere, described here). Names starting with `.` or `_` are skipped:
// shared styles and scripts. Page titles are the file names; `scanStory` reads the real ones.
export async function scanPrototypes(r: Reader, root: string): Promise<Prototype[]> {
  const dir = (await scrumPaths(r, root)).prototypes
  const rel = dir.slice(root.length + 1)
  const entries = (await r.list(dir)).filter(e => !e.name.startsWith('.') && !e.name.startsWith('_'))
  const beside = (id: string) => entries.find(e => !e.isDir && e.name.toLowerCase() === `${id.toLowerCase()}.md`)?.name
  const out: Prototype[] = []
  const taken = new Set<string>()
  const add = async (id: string, path: string, pages: string[], doc: string | null) => {
    const record = prototypeRecord(doc === null ? null : await r.read(`${dir}/${doc}`))
    out.push({
      id,
      title: record.title || id,
      path: `${rel}/${path}`,
      entry: pages[0] === undefined ? null : `${rel}/${pages[0]}`,
      pages: pages.map(p => ({ path: `${rel}/${p}`, title: bareName(p.slice(p.lastIndexOf('/') + 1)) })),
      doc: doc === null ? null : `${rel}/${doc}`,
      status: record.status,
      stories: record.stories,
    })
  }
  for (const e of entries.filter(x => x.isDir)) {
    const files = (await r.list(`${dir}/${e.name}`)).filter(f => !f.isDir).map(f => f.name)
    const inside = files.find(f => PROTOTYPE_RECORDS.includes(f.toLowerCase()))
    const sibling = beside(e.name)
    const pages = files.filter(isPage).sort(pageOrder)
    // A folder of something else (shared assets, captures) has neither.
    if (pages.length === 0 && inside === undefined && sibling === undefined) continue
    if (sibling !== undefined) taken.add(sibling.toLowerCase())
    await add(e.name, e.name, pages.map(p => `${e.name}/${p}`), inside !== undefined ? `${e.name}/${inside}` : (sibling ?? null))
  }
  for (const e of entries.filter(x => !x.isDir && isPage(x.name))) {
    const id = bareName(e.name)
    if (out.some(p => p.id.toLowerCase() === id.toLowerCase())) continue
    const sibling = beside(id)
    if (sibling !== undefined) taken.add(sibling.toLowerCase())
    await add(id, e.name, [e.name], sibling ?? null)
  }
  for (const e of entries.filter(x => !x.isDir && /\.md$/i.test(x.name))) {
    const id = bareName(e.name)
    if (taken.has(e.name.toLowerCase()) || PROTOTYPE_RECORDS.includes(e.name.toLowerCase())) continue
    if (out.some(p => p.id.toLowerCase() === id.toLowerCase())) continue
    // Only a file with frontmatter is a record; a loose note is no prototype.
    if (lines((await r.read(`${dir}/${e.name}`)) ?? '')[0]?.trim() !== '---') continue
    await add(id, e.name, [], e.name)
  }
  return out.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
}

// One story by id, open or in `done/`, with the prototypes it is linked to. A story whose file
// is gone but that `done/INDEX.md` lists comes back with its index line and no sections; null
// when neither knows the id.
export async function scanStory(r: Reader, root: string, id: string): Promise<StoryDetail | null> {
  const paths = await scrumPaths(r, root)
  const fileIn = async (dir: string) =>
    (await r.list(dir)).find(f => !f.isDir && STORY_FILE.test(f.name) && sameStory(/^\d+/.exec(f.name)?.[0] ?? '', id))?.name
  const open = await fileIn(paths.requirements)
  const filed = open === undefined ? await fileIn(`${paths.requirements}/done`) : undefined
  const line = parseDoneIndex(await r.read(`${paths.requirements}/done/INDEX.md`)).find(s => sameStory(s.id, id)) ?? null
  const file =
    open !== undefined ? `${paths.requirements}/${open}` : filed !== undefined ? `${paths.requirements}/done/${filed}` : null
  const text = file === null ? null : await r.read(file)
  if (file === null || text === null) {
    if (line === null) return null
    return {
      id: line.id,
      title: line.title,
      status: 'done',
      kind: 'feature',
      created: null,
      path: null,
      isFiled: true,
      sprint: line.sprint,
      result: line.result,
      criteriaDone: 0,
      criteriaTotal: 0,
      deliverablesDone: 0,
      deliverablesTotal: 0,
      changeType: null,
      commit: null,
      sections: [],
      prototypes: [],
    }
  }
  const story = parseStoryDetail(file.slice(root.length + 1), text)
  const refs = storyPrototypeRefs(text, paths.prototypes.slice(root.length + 1))
  const prototypes: Prototype[] = []
  for (const proto of await scanPrototypes(r, root)) {
    if (!refs.includes(proto.id.toLowerCase()) && !proto.stories.some(s => sameStory(s, story.id))) continue
    const pages: PrototypePage[] = []
    for (const page of proto.pages) {
      pages.push({ ...page, title: pageTitle((await r.read(`${root}/${page.path}`)) ?? '') ?? page.title })
    }
    prototypes.push({ ...proto, pages })
  }
  return { ...story, isFiled: filed !== undefined, sprint: line?.sprint ?? null, result: line?.result ?? null, prototypes }
}

// A file under a folder that `TreeReader.tree` listed: its path from that folder with `/`.
export type TreeFile = { path: string; bytes: number; mtimeMs: number }

// `tree` lists every file under a folder, at any depth; an empty list for a missing folder.
export type TreeReader = Reader & { tree: (path: string) => Promise<TreeFile[]> }

const totalBytes = (list: { bytes: number }[]) => list.reduce((sum, x) => sum + x.bytes, 0)

// What the project's ai-scrum files weigh, and what of it is history that a cleanup may remove
// without losing a count or a number:
//   - a finished story's file, when `done/INDEX.md` lists the story (its line stays);
//   - what a finished sprint left beside its `sprint.md` (trail, review, test plan, logs),
//     except the newest finished sprint: `/roadmap` reads its review;
//   - a closed card, except the one with the highest id (the next card is numbered above it);
//   - a prototype whose record says `stopped`, or whose stories are all done.
// Nothing here removes anything: the items name what could go.
export async function scanFootprint(r: TreeReader, root: string): Promise<Footprint> {
  const paths = await scrumPaths(r, root)
  const rel = (path: string) => path.slice(root.length + 1)
  const groups: FootprintGroup[] = []
  const history: FootprintItem[] = []
  const group = (kind: FootprintKind, files: TreeFile[], items: FootprintItem[]) => {
    history.push(...items)
    groups.push({
      kind,
      files: files.length,
      bytes: totalBytes(files),
      historyFiles: items.reduce((sum, item) => sum + item.files, 0),
      historyBytes: totalBytes(items),
    })
  }
  const byId = (a: FootprintItem, b: FootprintItem) => a.id.localeCompare(b.id, undefined, { numeric: true })

  const storyFiles = await r.tree(paths.requirements)
  const index = parseDoneIndex(await r.read(`${paths.requirements}/done/INDEX.md`))
  const storyItems: FootprintItem[] = []
  for (const file of storyFiles) {
    const m = /^done\/((\d+)[^/]*\.md)$/.exec(file.path)
    const line = m?.[2] === undefined ? undefined : index.find(s => sameStory(s.id, m[2] ?? ''))
    if (m?.[1] === undefined || m[2] === undefined || line === undefined) continue
    storyItems.push({
      kind: 'stories',
      id: m[2],
      title: line.title,
      paths: [`${rel(paths.requirements)}/done/${m[1]}`],
      files: 1,
      bytes: file.bytes,
      at: file.mtimeMs,
    })
  }
  group('stories', storyFiles, storyItems.sort(byId))

  const sprintFiles = await r.tree(paths.sprints)
  const kept = new Set(sprintFiles.map(f => /^done\/(S\d+)\/sprint\.md$/.exec(f.path)?.[1]).filter(Boolean))
  const newest = [...kept].sort((a, b) => Number((a ?? '').slice(1)) - Number((b ?? '').slice(1))).pop()
  const sprintItems = new Map<string, FootprintItem>()
  for (const file of sprintFiles) {
    const m = /^done\/(S\d+)\/([^/]+)(\/)?/.exec(file.path)
    if (m?.[1] === undefined || m[2] === undefined || !kept.has(m[1]) || m[1] === newest) continue
    if (m[2] === 'sprint.md' && m[3] === undefined) continue
    const entry = `${rel(paths.sprints)}/done/${m[1]}/${m[2]}`
    const item = sprintItems.get(m[1]) ?? { kind: 'sprints' as const, id: m[1], title: '', paths: [], files: 0, bytes: 0, at: 0 }
    if (!item.paths.includes(entry)) item.paths.push(entry)
    item.files += 1
    item.bytes += file.bytes
    item.at = Math.max(item.at, file.mtimeMs)
    sprintItems.set(m[1], item)
  }
  group('sprints', sprintFiles, [...sprintItems.values()].sort(byId))

  const cardFiles = await r.tree(paths.asks)
  const closed = cardFiles.flatMap(file => {
    const m = /^done\/((A(\d+))[^/]*\.md)$/.exec(file.path)
    return m?.[1] === undefined || m[2] === undefined ? [] : [{ file, name: m[1], id: m[2], n: Number(m[3]) }]
  })
  const highest = Math.max(-1, ...closed.map(c => c.n))
  group(
    'cards',
    cardFiles,
    closed
      .filter(c => c.n !== highest)
      .map(c => ({
        kind: 'cards' as const,
        id: c.id,
        title: c.name.replace(/^A\d+-?/, '').replace(/\.md$/, '').replace(/-/g, ' '),
        paths: [`${rel(paths.asks)}/done/${c.name}`],
        files: 1,
        bytes: c.file.bytes,
        at: c.file.mtimeMs,
      }))
      .sort(byId),
  )

  const protoFiles = await r.tree(paths.prototypes)
  const protos = protoFiles.length === 0 ? [] : await scanPrototypes(r, root)
  const protoItems: FootprintItem[] = []
  if (protos.length > 0) {
    // Which story names which prototype: the open stories and the finished ones still on disk.
    const folder = rel(paths.prototypes)
    const stories: { id: string; isDone: boolean; refs: string[] }[] = []
    for (const file of storyFiles) {
      const m = /^(done\/)?(\d+)[^/]*\.md$/.exec(file.path)
      if (m?.[2] === undefined) continue
      const text = (await r.read(`${paths.requirements}/${file.path}`)) ?? ''
      stories.push({ id: m[2], isDone: m[1] !== undefined, refs: storyPrototypeRefs(text, folder) })
    }
    const isDoneStory = (id: string) =>
      !stories.some(s => !s.isDone && sameStory(s.id, id)) &&
      (stories.some(s => s.isDone && sameStory(s.id, id)) || index.some(s => sameStory(s.id, id)))
    for (const proto of protos) {
      const linked = [...proto.stories, ...stories.filter(s => s.refs.includes(proto.id.toLowerCase())).map(s => s.id)]
      if (proto.status !== 'stopped' && (linked.length === 0 || !linked.every(isDoneStory))) continue
      const own = proto.path.slice(folder.length + 1)
      const docBeside = proto.doc !== null && !proto.doc.startsWith(`${proto.path}/`) && proto.doc !== proto.path ? proto.doc : null
      const files = protoFiles.filter(
        f => f.path === own || f.path.startsWith(`${own}/`) || (docBeside !== null && f.path === docBeside.slice(folder.length + 1)),
      )
      if (files.length === 0) continue
      protoItems.push({
        kind: 'prototypes',
        id: proto.id,
        title: proto.title,
        paths: docBeside === null ? [proto.path] : [proto.path, docBeside],
        files: files.length,
        bytes: totalBytes(files),
        at: Math.max(...files.map(f => f.mtimeMs)),
      })
    }
  }
  group('prototypes', protoFiles, protoItems.sort(byId))

  return { groups, files: groups.reduce((sum, g) => sum + g.files, 0), bytes: totalBytes(groups), history }
}

import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import {
  activeSprint,
  cardAnswerLines,
  currentMilestone,
  indexCount,
  intakeFile,
  orderText,
  parseOrder,
  withIntakeColumn,
  parseIntake,
  parseFrictionLine,
  parseLastRelease,
  sprintDoneOn,
  isArchitectDue,
  isDebtDue,
  isDone,
  markdownSections,
  openCards,
  pageTitle,
  parseAdvice,
  parseAnswer,
  parseBranching,
  parseCard,
  parseDoneIndex,
  parseReleaseProfile,
  parseReleaseRecord,
  parseReleaseTrail,
  parseRoadmap,
  parseStageProfile,
  parseStoryDetail,
  parseTrail,
  scan,
  scanDoneStories,
  scanFootprint,
  scanPrototypes,
  scanStory,
  storyBlocks,
  storyPrototypeRefs,
  unplannedMilestones,
  unplannedStories,
  updateHints,
  withCardAnswer,
  withoutCardAnswer,
  withProfileValue,
} from '../hooks/scan'
import type { Reader, TreeReader } from '../hooks/scan'

// A project shaped like a real one: the roadmap's milestone table uses ids
// like `11.5` and a `#` column, as projects drift from the template.
const FILES: Record<string, string> = {
  '/proj/.claude/ai-scrum.md': [
    'requirements-path: docs/requirements',
    'sprints-path: docs/sprints',
    'roadmap-path: docs/ROADMAP.md',
  ].join('\n'),
  '/proj/.claude/ai-scrum.lock': '{ "ai-scrum-version": "4.5.0", "files": {} }',
  '/proj/.claude/tech-rules.lock': '{ "tech-rules-version": "2.4.0", "groups": [], "files": {} }',
  '/proj/.claude/commands/sprint.md': '---\ndescription: x\nmodel: sonnet\neffort: medium\n---\n',
  '/proj/.claude/commands/refine.md': '---\ndescription: x\nmodel: opus\neffort: high\n---\n',
  '/proj/.claude/commands/build.md': '---\ndescription: x\nmodel: sonnet\neffort: medium\n---\n',
  '/proj/.claude/commands/roadmap.md': '---\ndescription: x\nmodel: sonnet\neffort: medium\n---\n',
  '/proj/.claude/commands/release-check.md': '---\ndescription: x\nmodel: sonnet\neffort: medium\n---\n',
  '/home/.claude/plugins/installed_plugins.json': JSON.stringify({
    version: 2,
    plugins: {
      'ai-scrum@hantsch': [
        { scope: 'project', projectPath: 'C:\\other', version: '1.0.0' },
        { scope: 'user', version: '4.6.0' },
      ],
      'tech-rules@hantsch': [{ scope: 'user', version: '2.4.0' }],
    },
  }),
  '/home/.claude/plugins/known_marketplaces.json': JSON.stringify({
    hantsch: { installLocation: '/mk' },
  }),
  '/mk/.claude-plugin/marketplace.json': JSON.stringify({
    plugins: [
      { name: 'ai-scrum', version: '4.6.0' },
      { name: 'tech-rules', version: '2.5.0' },
    ],
  }),
  '/proj/docs/ROADMAP.md': [
    '# Roadmap',
    '',
    '## Where we stand',
    '',
    '- Phase 11, milestone 11.5 is being built in [S36](sprints/S36/sprint.md).',
    '- Next: `/roadmap plan` for 11.6.',
    '',
    '## Current phase',
    '',
    'Phase 11 — codebase health, source [review](reviews/x.md).',
    '',
    '| #    | Milestone          | Status          | Sprint(s)                    | Note |',
    '| ---- | ------------------ | --------------- | ---------------------------- | ---- |',
    '| 11.4 | User feedback      | done 2026-10-27 | [S35](sprints/S35/review.md) | ok   |',
    '| 11.5 | Tests review       | ▶ **in progress** | [S36](sprints/S36/sprint.md) |      |',
    '| 11.6 | Packaging          | planned         |                              |      |',
    '',
    '## Open / unprioritised',
    '',
    '| Topic | State | Next step |',
    '| --- | --- | --- |',
    '| Plugin store | idea | `/concept` |',
    '',
    '## Follow-ups worth doing',
    '',
    '- flaky clock test — S35',
    '- <what, one line>',
    '',
    '## History',
  ].join('\r\n'),
  '/proj/docs/sprints/S36/sprint.md': [
    '---',
    'sprint: S36',
    'status: in-progress # planned | in-progress | done',
    'branch: # set by /sprint',
    'milestone: 11.5 — tests review',
    '---',
    '',
    '# Sprint S36 — A gate that blocks on the right things',
    '',
    '## Stories (in build order)',
    '',
    '- [x] 267 — Timing-ratio tests leave the blocking unit lane',
    '- [ ] 266 — Release waits for a green CI run',
    '',
    '## Notes',
  ].join('\n'),
  '/proj/docs/sprints/S36/progress.md': '- 09:52:01 · 266 · build · started\n- 09:58:12 · 266 · D1 · done\n',
  '/proj/docs/requirements/266-release.md': [
    '---',
    'id: 266',
    'title: Release waits for a green CI run',
    'status: draft # draft -> ready -> in-progress -> done',
    '---',
    '',
    '## Requirement',
    '',
    'A maintainer wants a release to wait for',
    'a green [CI run](../ci.md).',
    '',
    '## Acceptance Criteria',
    '',
    '- [ ] **AC1** — the release job needs',
    '      the CI job',
    '- [ ] **AC2** — ...',
    '',
    '## Deliverables',
    '',
    '- [ ] D1 — <smallest useful, individually acceptable result; names the files it touches>',
    '- [ ] D2 — ...',
  ].join('\n'),
  '/proj/docs/requirements/267-timing.md': [
    '---',
    'id: 267',
    'title: Timing-ratio tests leave the blocking unit lane',
    'status: in-progress',
    '---',
    '',
    '## Deliverables',
    '',
    '- [x] **D1** — move the tests',
    '- [ ] **D2** — update the lane map',
  ].join('\n'),
  '/proj/docs/requirements/280-installer.md': '---\nid: 280\ntitle: Installer signs the binary\nstatus: ready\n---\n',
}

const DIRS: Record<string, { name: string; isDir: boolean }[]> = {
  '/proj/.git/refs/heads': [
    { name: 'dev', isDir: false },
    { name: 'main', isDir: false },
  ],
  '/proj/docs/sprints': [
    { name: 'README.md', isDir: false },
    { name: 'S36', isDir: true },
    { name: '_TEMPLATE', isDir: true },
    { name: 'done', isDir: true },
  ],
  '/proj/docs/sprints/done': [
    { name: 'S01', isDir: true },
    { name: 'S02', isDir: true },
  ],
  '/proj/docs/requirements': [
    { name: '266-release.md', isDir: false },
    { name: '267-timing.md', isDir: false },
    { name: '280-installer.md', isDir: false },
    { name: 'README.md', isDir: false },
    { name: '_TEMPLATE.md', isDir: false },
    { name: 'done', isDir: true },
  ],
  '/proj/docs/requirements/done': [
    { name: '001-a.md', isDir: false },
    { name: 'INDEX.md', isDir: false },
  ],
}

const reader: Reader = {
  configDir: '/home/.claude',
  read: async path => FILES[path] ?? null,
  list: async path => DIRS[path] ?? [],
}

// The engine hands fs hooks native paths (`C:\proj\docs` on Windows).
const posix = (path: string) => path.replace(/^[A-Za-z]:/, '').replace(/\\/g, '/')

// The engine beneath the mod, answered from the fixtures above.
function project(
  on: On,
  overrides: Record<string, string> = {},
  dirs: Record<string, { name: string; isDir: boolean }[]> = {},
) {
  mock.clock(on, { now: 1_000_000 })
  mock.env(on, { USERPROFILE: '/home' })
  on('session.root', () => ({ value: '/proj' }))
  on('fs.read', (_, e) => {
    const text = overrides[posix(e.path)] ?? FILES[posix(e.path)]
    return text === undefined ? { deny: `ENOENT ${e.path}` } : { value: text }
  })
  on('fs.list', (_, e) => {
    const entries = dirs[posix(e.path)] ?? DIRS[posix(e.path)]
    return entries === undefined
      ? { deny: `ENOENT ${e.path}` }
      : { value: entries.map(d => ({ name: d.name, kind: d.isDir ? 'dir' : 'file', size: 0, mtimeMs: 0, isLink: false }) as const) }
  })
  on('agent.list', () => ({ value: [] }))
  on('command.register', () => ({ value: { command: 'scrum' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
}

const PANE = {
  plugin: 'scrum-cockpit',
  component: 'Pane',
  requestId: 'scrum-cockpit',
  props: {
    title: 'Scrum',
    isFocused: false,
    bodyColumns: 100,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 60 },
    view: {},
  },
} as const

const BAND = {
  plugin: 'scrum-cockpit',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isWorking: false,
    maxRows: 6,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 6 },
    view: {},
  },
} as const

test('the scanner reads milestones, sprints, stories and versions', async () => {
  const snap = await scan(reader, '/proj', 0)

  expect(snap.hasScrum).toBe(true)
  expect(snap.phase).toBe('Phase 11 — codebase health, source review.')
  expect(snap.milestones.map(m => m.id)).toEqual(['11.4', '11.5', '11.6'])
  expect(currentMilestone(snap)?.id).toBe('11.5')
  expect(unplannedMilestones(snap).map(m => m.id)).toEqual(['11.6'])

  const sprint = activeSprint(snap)
  expect(sprint?.id).toBe('S36')
  expect(sprint?.status).toBe('in-progress')
  expect(sprint?.title).toBe('A gate that blocks on the right things')
  expect(sprint?.stories.map(s => `${s.id}:${s.isDone}`)).toEqual(['267:true', '266:false'])
  expect(sprint?.lastTrail).toBe('- 09:58:12 · 266 · D1 · done')
  expect(snap.doneSprints).toBe(2)

  // Template placeholders are no deliverables.
  const byId = new Map(snap.stories.map(s => [s.id, s]))
  expect(byId.get('266')?.deliverablesTotal).toBe(0)
  expect(byId.get('267')?.deliverablesDone).toBe(1)
  expect(byId.get('267')?.deliverablesTotal).toBe(2)
  expect(byId.get('266')?.requirement).toEqual(['A maintainer wants a release to wait for a green CI run.'])
  expect(byId.get('266')?.criteria).toEqual(['- [ ] AC1 — the release job needs the CI job', '- [ ] AC2 — ...'])
  expect(unplannedStories(snap).map(s => s.id)).toEqual(['280'])
  expect(snap.doneStories).toBe(1)

  expect(snap.openTopics).toEqual(['Plugin store'])
  // A project from before the cards: no folder, no cards.
  expect(snap.cards).toEqual([])
  expect(snap.closedCards).toBe(0)
  // The legacy "Follow-ups worth doing" heading is the tech debt list; its placeholder is not.
  expect(snap.techDebt).toEqual({ count: 1, limit: 10, roadmapItems: 1, stories: [] })
  // A profile without `## Stage`: live, the behaviour from before stages.
  expect(snap.stage).toEqual({ name: 'live', isDefault: true, signals: [], advice: [] })
  // No review yet: every story INDEX.md lists counts; this fixture's INDEX.md is empty.
  expect(snap.architect).toEqual({ every: 20, since: 0, lastReview: null, hasSkill: false })
  expect(snap.launch['refine']).toEqual({ model: 'opus', effort: 'high' })
  expect(snap.launch['concept']).toEqual({ model: null, effort: null })
})

test('update hints: the project behind the plugin, the plugin behind the marketplace', async () => {
  const snap = await scan(reader, '/proj', 0)
  const hints = updateHints(snap)

  expect(snap.versions.find(v => v.plugin === 'ai-scrum')).toEqual({
    plugin: 'ai-scrum',
    inProject: '4.5.0',
    installed: '4.6.0',
    latest: '4.6.0',
    marketplace: 'hantsch',
  })
  expect(hints.map(h => `${h.plugin}:${h.command ?? '-'}`)).toEqual(['ai-scrum:/ai-scrum:setup', 'tech-rules:-'])
})

test('the pane shows the overview and its buttons start commands, on every surface', async ($, on) => {
  project(on)
  const submitted: string[] = []
  on('command.run', (_, e) => {
    submitted.push(`/${e.command} ${e.args}`.trim())
    return { text: '' }
  })
  on('ui.toast', () => ({ value: undefined }))
  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })

  for (const surface of ['terminal', 'vscode', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'refresh' })

    // A sprint runs: its cards, no backlog or next rows.
    expect((await ui.find({ type: 'Text', text: /^Stage/ }))?.text).toBe('Stage      live (default)')
    expect((await ui.find({ type: 'Text', text: /^Phase/ }))?.text).toBe('Phase      11 · codebase health, source review · 1/3 milestones')
    expect(await ui.find({ type: 'Text', text: /^Backlog/ })).toBeUndefined()
    expect(await ui.find({ key: 'plan-11.6' })).toBeUndefined()
    expect((await ui.find({ type: 'Text', text: /Now building/ }))?.text).toContain('story 2 of 2')
    expect((await ui.find({ type: 'Text', text: /^266 / }))?.text).toContain('Release waits for a green CI run')
    expect((await ui.find({ type: 'Text', text: /trail:/ }))?.text).toContain('D1 · done')
    expect(await ui.find({ type: 'Text', text: /^A maintainer/ })).toBeUndefined()
    await ui.press({ key: 'story-text' })
    expect((await ui.find({ type: 'Text', text: /^A maintainer/ }))?.text).toContain('green CI run')
    await ui.press({ key: 'story-text' })

    await ui.press({ key: 'sprint-resume' })
    await ui.unmount()
  }
  expect(submitted).toEqual(['/sprint S36', '/sprint S36', '/sprint S36'])
})

test('the band names the milestone and sprint and offers the project update', async ($, on) => {
  project(on)
  const submitted: string[] = []
  on('command.run', (_, e) => {
    submitted.push(`/${e.command} ${e.args}`.trim())
    return { text: '' }
  })
  on('ui.toast', () => ({ value: undefined }))
  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })

  const pane = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await pane.press({ key: 'refresh' })
  await pane.unmount()

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /11\.5/ }))?.text).toContain('S36 Build 1/2 · 266 D1')
  await ui.press({ key: 'update-ai-scrum' })
  expect(submitted).toEqual(['/ai-scrum:setup'])
  await ui.unmount()
})

test('a subagent shows with its activity while it runs, and as done after', async ($, on) => {
  project(on)
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'a1' }))
  on('tool.call', () => ({ result: {} }))
  on('turn.complete', () => ({ text: 'ok', reason: 'answer' }))
  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })

  await $.agent.spawn({
    tool_use_id: 't1',
    prompt: 'Build D2 of 267',
    description: 'build 267 D2',
    subagentType: 'general-purpose',
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'claude-opus-5-5',
    background: false,
    fork: false,
  })
  await $.tool.call({ tool: 'Edit', file_path: '/proj/src/lanes/map.ts', old_string: 'a', new_string: 'b', agentId: 'a1' })

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'refresh' })
  expect((await ui.find({ key: 'a-a1' }))?.text).toContain('build 267 D2')
  expect((await ui.find({ key: 'a-a1' }))?.text).toContain('Edit lanes/map.ts')
  await ui.unmount()
})

test('an old roadmap with a heading per milestone, and accepted counts as done', () => {
  const roadmap = parseRoadmap(
    [
      '## Current phase: 3 — Accuracy & breadth',
      '',
      '### M5 — Exact context windows — ✔ accepted (2026-08-23)',
      'Sprints: [S05](sprints/done/S05/sprint.md) — `done`; see [review](sprints/done/S05/review.md)',
      '### M7 — Second agent — planned',
      '',
      '## Open / unprioritised',
    ].join('\n'),
  )

  expect(roadmap.phase).toBe('3 — Accuracy & breadth')
  expect(roadmap.milestones.map(m => `${m.id}|${m.name}|${m.sprints.join(',')}`)).toEqual([
    'M5|Exact context windows|S05',
    'M7|Second agent|',
  ])
  expect(isDone(roadmap.milestones[0]?.status ?? '')).toBe(true)
  expect(isDone('accepted')).toBe(true)
  expect(isDone('planned')).toBe(false)
})

test('a running sprint names the current milestone even when the roadmap still says planned', async () => {
  const snap = await scan(reader, '/proj', 0)
  const lagging = {
    ...snap,
    milestones: snap.milestones.map(m => (m.id === '11.5' ? { ...m, status: 'planned' } : m)),
  }

  expect(currentMilestone(lagging)?.id).toBe('11.5')
})

test('the trail names the phase, the story in focus and its stage', () => {
  const trail = (...l: string[]) => l.map(x => `- 2026-10-28 ${x}`).join('\n')

  expect(parseTrail(null, 'planned').phase).toBe('planned')
  expect(parseTrail(null, 'in-progress').phase).toBe('clarify')

  const refining = parseTrail(trail('10:02 · refine · 022 023 · started'), 'in-progress')
  expect(refining.phase).toBe('refine')
  expect(refining.refineIds).toEqual(['022', '023'])
  expect(parseTrail(trail('12:15 · refine · 001-004 · started'), 'in-progress').refineIds).toEqual(['001', '002', '003', '004'])

  const building = parseTrail(
    trail(
      '10:02 · refine · 022 023 · started',
      '10:14 · 022 · build · started',
      '10:20 · 022 · D1 Parser · started',
      '10:24 · 022 · D1 Parser · done',
      '10:26 · 022 · story · done',
      '10:27 · 023 · build · started',
      '10:29 · 023 · D2 Lane map · started',
    ),
    'in-progress',
  )
  expect(building.phase).toBe('build')
  expect(building.focus).toBe('023')
  expect(building.stage).toBe('implement')
  expect(building.step).toBe('D2 Lane map')
  expect(building.stepAt).toBe('2026-10-28 10:29')
  expect(building.storyMinutes).toEqual({ '022': 12 })

  const reviewing = parseTrail(trail('10:27 · 023 · build · started', '10:40 · 023 · review 1 · started'), 'in-progress')
  expect(`${reviewing.stage}|${reviewing.step}`).toBe('review|review 1')

  const blocked = parseTrail(trail('10:27 · 023 · verify · blocked: e2e red'), 'in-progress')
  expect(`${blocked.stage}|${blocked.step}`).toBe('blocked|e2e red')

  const gate = parseTrail(trail('11:00 · gate · e2e-all · started'), 'in-progress')
  expect(`${gate.phase}|${gate.step}`).toBe('gate|e2e-all')
  expect(parseTrail(trail('11:00 · gate · e2e-all · started', '11:20 · gate · e2e-all · done'), 'in-progress').phase).toBe('review')
})

test('refinement lists the stories still refining with their agent, and counts the refined ones', async ($, on) => {
  project(on, { '/proj/docs/sprints/S36/progress.md': '- 2026-10-28 10:02 · refine · 266 267 · started\n' })
  on('agent.spawn', () => ({ model: 'claude-opus-5-5', agentId: 'r1' }))
  on('tool.call', () => ({ result: {} }))
  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })

  const first = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await first.press({ key: 'refresh' })
  await first.unmount()

  await $.agent.spawn({
    tool_use_id: 't1',
    prompt: 'Refine story 266 along refine.md',
    description: 'Refine 266',
    subagentType: 'general-purpose',
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'claude-opus-5-5',
    background: false,
    fork: false,
  })
  await $.tool.call({ tool: 'Read', file_path: '/proj/src/release/ci.ts', agentId: 'r1' })

  for (const surface of ['terminal', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    // 267 is no draft any more, 266 still is.
    expect((await ui.find({ type: 'Text', text: /^\d+\/\d+ refined$/ }))?.text).toBe('1/2 refined')
    expect((await ui.find({ type: 'Text', text: /→ Read/ }))?.text).toContain('release/ci.ts')
    expect((await ui.find({ type: 'Text', text: /✓ refined/ }))?.text).toBe('✓ refined 267')
    // Its agent is a row of the refine card, not repeated in the agents list.
    expect(await ui.find({ key: 'a-r1' })).toBeUndefined()
    await ui.unmount()
  }
})

test('in build the story in focus shows its builder and the agent the builder spawned', async ($, on) => {
  project(on)
  on('agent.spawn', (_, e) => ({ model: 'claude-sonnet-5-5', agentId: e.description.startsWith('Build') ? 'b1' : 'd1' }))
  on('tool.call', () => ({ result: {} }))
  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })

  const first = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await first.press({ key: 'refresh' })
  await first.unmount()

  const spawn = { subagentType: 'general-purpose', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: false, fork: false } as const
  await $.agent.spawn({ ...spawn, tool_use_id: 't1', prompt: 'Implement story 266 along build.md', description: 'Build 266' })
  // The deliverable agent names no story: it is the builder's.
  await $.agent.spawn({ ...spawn, tool_use_id: 't2', prompt: 'D2 of the plan', description: 'D2 release gate', parentAgentId: 'b1' })
  await $.tool.call({ tool: 'Edit', file_path: '/proj/src/release/gate.ts', old_string: 'a', new_string: 'b', agentId: 'd1' })

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ key: 'a-b1' }))?.text).toContain('Build 266')
  expect((await ui.find({ key: 'a-d1' }))?.text).toContain('└')
  expect((await ui.find({ type: 'Text', text: /→ Edit/ }))?.text).toContain('release/gate.ts')
  // Agents are at work, so no resume button.
  expect(await ui.find({ key: 'sprint-resume' })).toBeUndefined()
  await ui.unmount()
})

// A profile from before `sprint-branch`, CRLF as Windows checkouts have it.
const OLD_PROFILE = [
  'sprints-path: docs/sprints',
  '',
  '## Branching',
  '',
  'branch-base: dev <!-- branch a sprint is cut from -->',
  'sprint-branch-pattern: sprint/{id}',
  'auto-commit-per-story: true <!-- once per story -->',
  'protected-branches: main',
  '',
].join('\r\n')

test('a branching value is replaced in place, and a missing key lands after its anchor', () => {
  const set = withProfileValue(OLD_PROFILE, 'branch-base', 'main', 'branch-base')
  expect(set).toBe(OLD_PROFILE.replace('branch-base: dev <!--', 'branch-base: main <!--'))

  const added = withProfileValue(OLD_PROFILE, 'sprint-branch', 'false', 'branch-base')
  expect(added).toContain('branch-base: dev <!-- branch a sprint is cut from -->\r\nsprint-branch: false\r\nsprint-branch-pattern')

  expect(parseBranching(added, ['dev', 'main'])).toEqual({
    base: 'dev',
    isSprintBranch: false,
    pattern: 'sprint/{id}',
    isAutoCommit: true,
    protectedBranches: ['main'],
    branches: ['dev', 'main'],
  })
  // No key at all is the behaviour from before the key existed.
  expect(parseBranching(OLD_PROFILE, []).isSprintBranch).toBe(true)
})

test('settings: the branching is shown, and locked while a sprint runs', async ($, on) => {
  project(on, { '/proj/.claude/ai-scrum.md': OLD_PROFILE })
  on('ui.toast', () => ({ value: undefined }))
  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })

  const pane = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await pane.press({ key: 'refresh' })
  expect((await pane.find({ type: 'Text', text: /⎇/ }))?.text).toBe('⎇ dev → sprint/{id}')
  await pane.unmount()

  const ui = await $.ui.mount({ ...PANE, requestId: 'scrum-settings', surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /is running/ }))?.text).toContain('S36')
  expect(await ui.find({ key: 'mode' })).toBeUndefined()
  await ui.unmount()
})

test('settings: switching to direct commits writes the profile line, on every surface with fields', async ($, on) => {
  const sprint = FILES['/proj/docs/sprints/S36/sprint.md'] ?? ''
  project(on, {
    '/proj/.claude/ai-scrum.md': OLD_PROFILE,
    '/proj/docs/sprints/S36/sprint.md': sprint.replace('status: in-progress', 'status: done'),
  })
  const written: { path: string; text: string }[] = []
  on('fs.write', (_, e) => {
    written.push({ path: posix(e.path), text: e.text })
    return { value: undefined }
  })
  on('ui.toast', () => ({ value: undefined }))
  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })

  for (const surface of ['terminal', 'vscode', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, requestId: 'scrum-settings', surface })
    await ui.press({ key: 'refresh' })
    await ui.select({ key: 'mode', value: 'false' })
    await ui.unmount()
  }
  expect(written.length).toBe(3)
  expect(written[0]?.path).toBe('/proj/.claude/ai-scrum.md')
  expect(written[0]?.text).toBe(OLD_PROFILE.replace('-->\r\n', '-->\r\nsprint-branch: false\r\n'))

  const ui = await $.ui.mount({ ...PANE, requestId: 'scrum-settings', surface: 'terminal' })
  await ui.select({ key: 'base', value: 'main' })
  expect(written[3]?.text).toContain('branch-base: main <!--')
  await ui.unmount()
})

// --- the release check: phase 4 and /release-check, from .git/ai-scrum/ ---

const TRAIL_RUNNING = [
  '- 2026-10-30 15:02 · S36 · roadmap-check · started',
  '- 2026-10-30 15:04 · S36 · roadmap-check · done',
  '- 2026-10-30 15:05 · S36 · release-check · started · watch /tmp/ai-scrum-release-check/proj/run.log',
].join('\n')
const VERDICT = 'releasable: yes · merge of 612487d into origin/main@0f1bdb8 · next release 1.2.0 (minor) · 6/6 blocking steps green'
const TRAIL_DONE = `${TRAIL_RUNNING}\n- 2026-10-30 15:19 · S36 · release-check · done · ${VERDICT}\n`

const RECORDS = [
  { head: 'aaaaaaa1', verdict: 'yes', at: '2026-10-01T10:00:00Z', outcome: { result: 'green', pr: 'green', release: 'green' } },
  { head: 'bbbbbbb2', verdict: 'yes', at: '2026-10-08T10:00:00Z', outcome: { result: 'missed', pr: 'red: validate › validate › Test · https://x/1', release: 'pending' } },
  { head: 'ccccccc3', verdict: 'NO', at: '2026-10-15T10:00:00Z', outcome: { result: 'not-confirmed', pr: 'green', release: 'green' } },
  { head: 'ddddddd4', verdict: 'NO', at: '2026-10-20T10:00:00Z', outcome: { result: 'superseded', pr: 'red: validate · https://x/2', release: 'none' } },
  { head: 'eeeeeee5', verdict: 'yes', at: '2026-10-22T10:00:00Z', outcome: { result: 'green', pr: 'green', release: 'green' } },
  { head: 'fffffff6', verdict: 'yes', at: '2026-10-30T14:19:00Z' },
]
  .map(r => JSON.stringify(r))
  .join('\n')

test('the release trail says what runs, and keeps the last verdict while the next step runs', () => {
  expect(parseReleaseTrail(null)).toBeNull()

  const running = parseReleaseTrail(TRAIL_RUNNING)
  expect(running?.sprint).toBe('S36')
  expect(running?.step).toBe('release-check')
  expect(running?.isRunning).toBe(true)
  expect(running?.startedAt).toBe('2026-10-30 15:05')
  expect(running?.watch).toBe('/tmp/ai-scrum-release-check/proj/run.log')
  expect(running?.verdict).toBeNull()

  const done = parseReleaseTrail(TRAIL_DONE)
  expect(done?.isRunning).toBe(false)
  expect(done?.startedAt).toBe('2026-10-30 15:05')
  expect(done?.endedAt).toBe('2026-10-30 15:19')
  expect(done?.kind).toBe('yes')
  expect(done?.verdict).toBe(VERDICT)

  // The next sprint's phase 4 starts: still running, the last verdict stays known.
  const next = parseReleaseTrail(`${TRAIL_DONE}- 2026-11-06 09:00 · S37 · roadmap-check · started\n`)
  expect(`${next?.sprint}|${next?.step}|${next?.isRunning}|${next?.kind}`).toBe('S37|roadmap-check|true|yes')

  // Run by hand: no sprint.
  const byHand = parseReleaseTrail('- 2026-10-30 16:00 · - · release-check · done · releasable: NO — Test: 1 red · fix it\n')
  expect(`${byHand?.sprint}|${byHand?.kind}`).toBe('null|NO')
})

test('the release record counts green cycles the way /release-check B7 does', () => {
  expect(parseReleaseRecord(null)).toBeNull()
  expect(parseReleaseRecord('\n')).toBeNull()

  const record = parseReleaseRecord(`${RECORDS}\nnot json\n`)
  // Newest first: pending skipped, green, superseded skipped, not-confirmed, then missed ends it.
  expect(record?.streak).toBe(2)
  expect(record?.missed).toEqual([{ head: 'bbbbbbb', at: '2026-10-08T10:00:00Z', red: 'red: validate › validate › Test · https://x/1' }])
  expect(record?.notConfirmed).toBe(1)
  expect(record?.pending).toBe(1)
  expect(record?.total).toBe(6)
})

test('a finished sprint in its phase 4 stays the sprint in focus, with the release check as its card', async ($, on) => {
  const sprint = FILES['/proj/docs/sprints/S36/sprint.md'] ?? ''
  project(on, {
    '/proj/docs/sprints/S36/sprint.md': sprint.replace('status: in-progress', 'status: done').replace('- [ ] 266', '- [x] 266'),
    '/proj/.git/ai-scrum/trail.md': TRAIL_RUNNING,
  })
  on('ui.toast', () => ({ value: undefined }))
  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })

  const pane = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await pane.press({ key: 'refresh' })
  expect((await pane.find({ type: 'Text', text: /^Release check · S36/ }))?.text).toBe('Release check · S36 phase 4')
  expect((await pane.find({ type: 'Text', text: /^watch / }))?.text).toContain('run.log')
  // Nothing runs in this test: the run died, so /sprint S36 resumes phase 4.
  expect((await pane.find({ key: 'sprint-resume' }))?.text).toBe('Resume · sonnet/medium')
  // A check is running: no second one from here.
  expect(await pane.find({ key: 'release-check' })).toBeUndefined()
  await pane.unmount()

  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await band.find({ type: 'Text', text: /S36/ }))?.text).toContain('S36 Release 2/2 · Release check')
  await band.unmount()
})

test('after the check: the verdict, the record, a missed one loudly, and the button', async ($, on) => {
  project(on, { '/proj/.git/ai-scrum/trail.md': TRAIL_DONE, '/proj/.git/ai-scrum/release-checks.jsonl': RECORDS })
  const submitted: string[] = []
  on('command.run', (_, e) => {
    submitted.push(`/${e.command} ${e.args}`.trim())
    return { text: '' }
  })
  on('ui.toast', () => ({ value: undefined }))
  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })

  for (const surface of ['terminal', 'vscode', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'refresh' })
    expect((await ui.find({ type: 'Text', text: /^releasable:/ }))?.text).toContain('next release 1.2.0 (minor)')
    expect((await ui.find({ type: 'Text', text: /^record:/ }))?.text).toBe(
      'record: 2 green cycles in a row · 1 missed · 1 not confirmed · 1 pending',
    )
    expect((await ui.find({ type: 'Text', text: /missed: yes on/ }))?.text).toContain('bbbbbbb (2026-10-08) → red: validate')
    // S36 is still in progress: the sprint, not phase 4, is in focus.
    expect((await ui.find({ type: 'Text', text: /Now building/ }))?.text).toContain('story 2 of 2')
    await ui.press({ key: 'release-check' })
    await ui.unmount()
  }
  expect(submitted).toEqual(['/release-check', '/release-check', '/release-check'])

  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await band.find({ type: 'Text', text: /missed/ }))?.text).toContain('release check missed 1×')
  await band.unmount()
})

test('settings: the release keys are shown, and a profile without them is told where they come from', async ($, on) => {
  expect(parseReleaseProfile('release-branch: main\nrelease-verify: auto <!-- auto | cmd | none -->\n')).toEqual({
    branch: 'main',
    verify: 'auto',
    plan: null,
    dryRun: null,
    changelogStyle: null,
    commitStyle: null,
  })

  project(on, { '/proj/.claude/ai-scrum.md': `${OLD_PROFILE}\r\n## Release\r\n\r\nrelease-branch: main\r\nrelease-verify: none\r\n` })
  on('ui.toast', () => ({ value: undefined }))
  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, requestId: 'scrum-settings', surface: 'terminal' })
  await ui.press({ key: 'refresh' })
  expect((await ui.find({ type: 'Text', text: /^Release branch:/ }))?.text).toBe('Release branch: main')
  expect((await ui.find({ type: 'Text', text: /^Release check:/ }))?.text).toBe('Release check: none')
  expect((await ui.find({ type: 'Text', text: /^Dry run:/ }))?.text).toBe('Dry run: — (not set)')
  await ui.unmount()

  const old = await $.ui.mount({ ...PANE, requestId: 'scrum-settings', surface: 'vscode' })
  expect(await old.find({ type: 'Text', text: /No ## Release keys/ })).toBeUndefined()
  await old.unmount()
})

test('settings: an older profile without release keys points at setup', async ($, on) => {
  project(on, { '/proj/.claude/ai-scrum.md': OLD_PROFILE })
  on('ui.toast', () => ({ value: undefined }))
  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, requestId: 'scrum-settings', surface: 'terminal' })
  await ui.press({ key: 'refresh' })
  expect((await ui.find({ type: 'Text', text: /No ## Release keys/ }))?.text).toContain('/ai-scrum:setup')
  await ui.unmount()
})

// --- the stage: the profile's thresholds, the roadmap's advice, and the idle view's rows ---

const STAGE_PROFILE = [
  'requirements-path: docs/requirements',
  'sprints-path: docs/sprints',
  'roadmap-path: docs/ROADMAP.md',
  '',
  '## Stage',
  '',
  'stage: mvp <!-- prototype | mvp | stable | live -->',
  'core-journeys: sign in, place an order',
  'tech-debt-limit: 2 <!-- open tech-debt items before a cleanup sprint -->',
  'architect-review-every: 3',
  'architecture-path: docs/arch',
  '',
].join('\r\n')

const STAGE_ROADMAP = [
  '# Roadmap',
  '',
  '## Where we stand',
  '',
  '1 — The King moves in',
  '- Waiting on you: merging dev; manual residue for S07.',
  '',
  '## Stage',
  '',
  '<!-- written by /roadmap check -->',
  'Stage: mvp · signals: real users, a second contributor',
  '- Tech debt is at its limit: plan a cleanup sprint — `/roadmap plan debt` · since S07',
  '- Time for an outside look at the architecture — `/solution-architect` · since S06',
  '- <one line of advice> — `<command>` · since <SNN>',
  '',
  '## Current phase: 1 — The King moves in',
  '',
  '| # | Milestone | Status | Sprint(s) | Note |',
  '| --- | --- | --- | --- | --- |',
  '| M1 | Sign in | done | S01 | |',
  '| M2 | Orders | planned | | |',
  '',
  '## Tech debt',
  '',
  '- flaky clock test — S05',
  '- <what> — <source>',
  '',
].join('\r\n')

const DEBT_STORY = '---\nid: 281\ntitle: Drop the old clock shim\nstatus: ready\nkind: debt\n---\n'
const INDEX = [
  '# Done',
  '',
  '- 001 — Sign in · S01 · accepted',
  '- 002 — Sign out · S01 · accepted',
  '- 003 — Orders list · S02 · accepted',
  '- 004 — Order detail · S02 · accepted',
  '',
].join('\n')

test('the roadmap stage section: its signals and advice, placeholders dropped', () => {
  const roadmap = parseRoadmap(STAGE_ROADMAP)
  expect(roadmap.signals).toEqual(['real users', 'a second contributor'])
  expect(roadmap.advice).toEqual([
    { text: 'Tech debt is at its limit: plan a cleanup sprint', command: '/roadmap plan debt', since: 'S07' },
    { text: 'Time for an outside look at the architecture', command: '/solution-architect', since: 'S06' },
  ])
  // The new heading, and the placeholder line in it.
  expect(roadmap.debtItems).toBe(1)
  expect(parseAdvice('- Keep going')).toEqual({ text: 'Keep going', command: null, since: null })
  expect(parseAdvice('- <one line of advice>')).toBeNull()

  expect(parseStageProfile(STAGE_PROFILE)).toEqual({ stage: 'mvp', isDefault: false, debtLimit: 2, architectEvery: 3 })
  expect(parseStageProfile('stage:\narchitect-review-every: 0\n')).toEqual({
    stage: 'live',
    isDefault: true,
    debtLimit: 10,
    architectEvery: 0,
  })
  expect(indexCount(INDEX)).toBe(4)
  expect(indexCount(null)).toBe(0)
})

test('tech debt counts the roadmap list and the open debt stories; the architect count runs from the newest review', async () => {
  const files: Record<string, string> = {
    ...FILES,
    '/proj/.claude/ai-scrum.md': STAGE_PROFILE,
    '/proj/docs/ROADMAP.md': STAGE_ROADMAP,
    '/proj/docs/requirements/281-clock.md': DEBT_STORY,
    // A done debt story is no debt any more.
    '/proj/docs/requirements/282-old.md': '---\nid: 282\ntitle: Old debt\nstatus: done\nkind: debt\n---\n',
    '/proj/docs/requirements/done/INDEX.md': INDEX,
    '/proj/docs/arch/2026-09-01-solution-review.md': '---\ndate: 2026-09-01\nstage: prototype\nstories-done: 0\n---\n',
    '/proj/docs/arch/2026-10-12-solution-review.md': '---\ndate: 2026-10-12\nstage: mvp\nstories-done: 2\n---\n',
  }
  const dirs: Record<string, { name: string; isDir: boolean }[]> = {
    ...DIRS,
    '/proj/docs/requirements': [
      ...(DIRS['/proj/docs/requirements'] ?? []),
      { name: '281-clock.md', isDir: false },
      { name: '282-old.md', isDir: false },
    ],
    '/proj/docs/arch': [
      { name: '2026-10-12-solution-review.md', isDir: false },
      { name: '2026-09-01-solution-review.md', isDir: false },
      { name: 'README.md', isDir: false },
    ],
  }
  const r: Reader = { configDir: '/home/.claude', read: async p => files[p] ?? null, list: async p => dirs[p] ?? [] }
  const snap = await scan(r, '/proj', 0)

  expect(snap.stage).toEqual({
    name: 'mvp',
    isDefault: false,
    signals: ['real users', 'a second contributor'],
    advice: parseRoadmap(STAGE_ROADMAP).advice,
  })
  expect(snap.stories.find(s => s.id === '281')?.kind).toBe('debt')
  expect(snap.stories.find(s => s.id === '280')?.kind).toBe('feature')
  expect(snap.techDebt).toEqual({ count: 2, limit: 2, roadmapItems: 1, stories: ['281'] })
  expect(isDebtDue(snap)).toBe(true)
  // 4 lines in INDEX.md, 2 when the newest review was written.
  expect(snap.architect).toEqual({ every: 3, since: 2, lastReview: '2026-10-12', hasSkill: false })
  expect(isArchitectDue(snap)).toBe(false)

  // No review yet: every story INDEX.md lists; and the skill tech-rules installs is there.
  const SKILL = '/proj/.claude/skills/solution-architect/SKILL.md'
  const fresh: Reader = {
    ...r,
    read: async p =>
      p.startsWith('/proj/docs/arch/')
        ? null
        : p === SKILL
          ? '---\ndescription: x\nmodel: opus\neffort: high\n---\n'
          : (files[p] ?? null),
    list: async p => (p === '/proj/docs/arch' ? [] : (dirs[p] ?? [])),
  }
  const never = await scan(fresh, '/proj', 0)
  expect(never.architect).toEqual({ every: 3, since: 4, lastReview: null, hasSkill: true })
  expect(isArchitectDue(never)).toBe(true)
  expect(never.launch['solution-architect']).toEqual({ model: 'opus', effort: 'high' })
})

test('a release check skipped for the stage is `not tracked`', () => {
  const skipped = parseReleaseTrail(
    `${TRAIL_DONE}- 2026-11-06 10:00 · S37 · release-check · done · releasable: not tracked · stage mvp\n`,
  )
  expect(`${skipped?.kind}|${skipped?.isRunning}|${skipped?.verdict}`).toBe(
    'not tracked|false|releasable: not tracked · stage mvp',
  )
})

// The idle view: S36 is done, nothing runs, no sprint is planned.
const IDLE: Record<string, string> = {
  '/proj/.claude/ai-scrum.md': STAGE_PROFILE,
  '/proj/docs/ROADMAP.md': STAGE_ROADMAP,
  '/proj/docs/sprints/S36/sprint.md': (FILES['/proj/docs/sprints/S36/sprint.md'] ?? '').replace(
    'status: in-progress',
    'status: done',
  ),
  '/proj/docs/requirements/281-clock.md': DEBT_STORY,
  '/proj/docs/requirements/done/INDEX.md': INDEX,
  '/proj/.git/ai-scrum/trail.md': '- 2026-11-01 10:00 · S36 · release-check · done · releasable: not tracked · stage mvp\n',
}
const IDLE_DIRS = {
  '/proj/docs/requirements': [...(DIRS['/proj/docs/requirements'] ?? []), { name: '281-clock.md', isDir: false }],
}

test('idle: a few rows with their numbers, one button where a threshold is reached, the backlog folded', async ($, on) => {
  project(on, IDLE, IDLE_DIRS)
  const submitted: string[] = []
  on('command.run', (_, e) => {
    submitted.push(`/${e.command} ${e.args}`.trim())
    return { text: '' }
  })
  on('ui.toast', () => ({ value: undefined }))
  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })

  for (const surface of ['terminal', 'vscode', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'refresh' })
    // No "Where we stand" text, no "Waiting on you".
    expect(await ui.find({ type: 'Text', text: /King moves in$/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /Waiting on|merging dev/ })).toBeUndefined()

    expect((await ui.find({ key: 'stage-toggle' }))?.text).toBe('Stage      mvp · 2 advice  ▸')
    expect((await ui.find({ type: 'Text', text: /^Phase/ }))?.text).toBe('Phase      1 · The King moves in · 1/2 milestones')
    expect((await ui.find({ type: 'Text', text: /^Release/ }))?.text).toBe('Release    not tracked (stage mvp)')
    // 1 roadmap item and story 281: the limit of 2, so red and the one button.
    expect((await ui.find({ type: 'Text', text: /^Tech debt/ }))?.text).toBe('Tech debt  2 / 2  ██████████')
    expect((await ui.find({ key: 'debt-plan' }))?.text).toBe('Plan tech-debt cleanup · sonnet/medium')
    // No review yet: all 4 INDEX lines, past 3; no skill, so a hint instead of the button.
    expect((await ui.find({ type: 'Text', text: /^Architect/ }))?.text).toContain('4 / 3')
    expect((await ui.find({ type: 'Text', text: /^Architect/ }))?.text).toContain('never reviewed')
    expect(await ui.find({ key: 'architect' })).toBeUndefined()
    expect((await ui.find({ type: 'Text', text: /needs tech-rules/ }))?.text).toBe('needs tech-rules (/tech-rules:setup)')
    expect((await ui.find({ key: 'backlog-toggle' }))?.text).toBe('Backlog    4 open · 2 ready · 4 unplanned  ▸')
    expect((await ui.find({ type: 'Text', text: /^Next/ }))?.text).toBe('Next       no sprint planned')

    // Folded: no per-story rows until the backlog is opened.
    expect(await ui.find({ key: 'go-280' })).toBeUndefined()
    await ui.press({ key: 'backlog-toggle' })
    expect((await ui.find({ key: 'go-280' }))?.text).toBe('Build · sonnet/medium')
    expect((await ui.find({ key: 'plan-M2' }))?.text).toBe('Plan · sonnet/medium')
    await ui.press({ key: 'go-280' })
    await ui.press({ key: 'backlog-toggle' })

    expect(await ui.find({ key: 'advice-go-0' })).toBeUndefined()
    await ui.press({ key: 'stage-toggle' })
    expect((await ui.find({ type: 'Text', text: /signals:/ }))?.text).toContain('real users, a second contributor')
    expect((await ui.find({ key: 'advice-go-0' }))?.text).toBe('/roadmap plan debt · sonnet/medium')
    // The skill is not installed here: the label is the command alone.
    expect((await ui.find({ key: 'advice-go-1' }))?.text).toBe('/solution-architect')
    await ui.press({ key: 'advice-go-0' })
    await ui.press({ key: 'stage-toggle' })

    await ui.press({ key: 'debt-plan' })
    await ui.press({ key: 'plan-next' })
    await ui.unmount()
  }
  expect(submitted.slice(0, 4)).toEqual(['/build 280', '/roadmap plan debt', '/roadmap plan debt', '/roadmap plan'])
  expect(submitted.length).toBe(12)

  // The band: one amber hint for both thresholds, no button of its own; not tracked is no news.
  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await band.find({ type: 'Text', text: /^⚠ tech debt/ }))?.text).toBe(
    '⚠ tech debt 2/2 · architect review due (4 stories)',
  )
  expect(await band.find({ type: 'Text', text: /releasable/ })).toBeUndefined()
  await band.unmount()
})

test('idle: below the thresholds no button and no band hint; a planned sprint starts from the next row', async ($, on) => {
  const sprint = FILES['/proj/docs/sprints/S36/sprint.md'] ?? ''
  project(
    on,
    {
      ...IDLE,
      '/proj/.claude/ai-scrum.md': STAGE_PROFILE.replace('tech-debt-limit: 2', 'tech-debt-limit: 10').replace(
        'architect-review-every: 3',
        'architect-review-every: 0',
      ),
      '/proj/docs/sprints/S36/sprint.md': sprint.replace('status: in-progress', 'status: planned'),
      '/proj/.git/ai-scrum/trail.md': TRAIL_DONE,
    },
    IDLE_DIRS,
  )
  const submitted: string[] = []
  on('command.run', (_, e) => {
    submitted.push(`/${e.command} ${e.args}`.trim())
    return { text: '' }
  })
  on('ui.toast', () => ({ value: undefined }))
  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'refresh' })
  expect((await ui.find({ type: 'Text', text: /^Tech debt/ }))?.text).toBe('Tech debt  2 / 10  ██░░░░░░░░')
  expect(await ui.find({ key: 'debt-plan' })).toBeUndefined()
  // every 0: the architect row is off.
  expect(await ui.find({ type: 'Text', text: /^Architect/ })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /^Release/ }))?.text).toBe('Release    ✓ yes · 1.2.0')
  expect((await ui.find({ type: 'Text', text: /^Next/ }))?.text).toBe('Next       S36 planned · 2 stories')
  expect((await ui.find({ key: 'sprint-start' }))?.text).toBe('Start S36 · sonnet/medium')
  // The planned sprint has no card of its own in the idle view.
  expect(await ui.find({ type: 'Text', text: /\(planned\)$/ })).toBeUndefined()
  await ui.press({ key: 'sprint-start' })
  await ui.unmount()
  expect(submitted).toEqual(['/sprint S36'])

  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await band.find({ type: 'Text', text: /^⚠ tech debt/ })).toBeUndefined()
  await band.unmount()
})

// The cards as ai-scrum writes them (its `asks/README.md`): the fixed headings are English,
// the text is the project's.
const DECIDE_CARD = [
  '---',
  'id: A007',
  'kind: decide',
  'status: open',
  'story: 266',
  'sprint: none',
  'holds: story 266 stays draft',
  'assumed: none',
  'created: 2026-12-07',
  '---',
  '',
  '# Which run does the release wait for?',
  '',
  '## Context',
  '',
  'Story 266 lets a release wait for CI, and the requirement',
  'does not say for which run of [the workflow](../ci.md).',
  '',
  '## Task',
  '',
  '1. **The run of the merge commit**: what `main` is at; one more run',
  '   per release.',
  '2. **The PR\'s last run:** no extra run; misses a merge that breaks.',
  '3. **Either, by a setting**',
  '',
  '## Evidence',
  '',
  'none',
  '',
  '## Answer',
  '',
].join('\n')

const LOOK_CARD = [
  '---',
  'id: A012',
  'kind: look',
  'status: answered',
  'story: 001',
  'sprint: S36',
  'holds: nothing',
  'assumed: none',
  'created: 2026-12-06',
  '---',
  '',
  '# The settings dialog in the dark theme',
  '',
  '## Context',
  '',
  'AC3 of story 001 is about contrast, which no test judges.',
  '',
  '## Task',
  '',
  '1. Start the app with `npm run dev`',
  '2. Open *Settings*, switch to the dark theme',
  '',
  'Expect: every label is readable,',
  'and the Save button is not grey on grey.',
  '',
  '## Evidence',
  '',
  '- `docs/sprints/S36/evidence/settings-dark.png`',
  '- [the log](docs/sprints/S36/evidence/dev.log)',
  '',
  '## Answer',
  '',
  'Done',
  'The Save button is fine, but the hint under',
  'the first field is too pale.',
].join('\r\n')

test('the scanner reads the cards: options, steps, the answer, and the story title from done/', async () => {
  const files: Record<string, string> = {
    ...FILES,
    '/proj/.claude/ai-scrum.md': `${FILES['/proj/.claude/ai-scrum.md']}\nasks-path: docs/cards/ <!-- the cards -->`,
    '/proj/docs/cards/A007-release-run.md': DECIDE_CARD,
    '/proj/docs/cards/A012-settings-dark.md': LOOK_CARD,
    // Closed by a command that did not get to move it: no card any more.
    '/proj/docs/cards/A003-stale.md': '---\nid: A003\nkind: do\nstatus: closed\n---\n\n# Push dev\n',
    '/proj/docs/requirements/done/001-a.md': '---\nid: 001\ntitle: Settings dialog\nstatus: done\n---\n',
  }
  const dirs: Record<string, { name: string; isDir: boolean }[]> = {
    ...DIRS,
    '/proj/docs/cards': [
      { name: 'A012-settings-dark.md', isDir: false },
      { name: 'A007-release-run.md', isDir: false },
      { name: 'A003-stale.md', isDir: false },
      { name: 'README.md', isDir: false },
      { name: 'done', isDir: true },
    ],
    '/proj/docs/cards/done': [
      { name: 'A001-merge-s35.md', isDir: false },
      { name: 'A002-push.md', isDir: false },
      { name: '.gitkeep', isDir: false },
    ],
  }
  const r: Reader = { configDir: '/home/.claude', read: async p => files[p] ?? null, list: async p => dirs[p] ?? [] }
  const snap = await scan(r, '/proj', 0)

  expect(snap.cards.map(c => `${c.id} ${c.kind} ${c.status}`)).toEqual(['A007 decide open', 'A012 look answered'])
  expect(snap.closedCards).toBe(3)
  expect(openCards(snap).map(c => c.id)).toEqual(['A007'])

  const [decide, look] = snap.cards
  expect(decide).toEqual({
    id: 'A007',
    path: 'docs/cards/A007-release-run.md',
    kind: 'decide',
    status: 'open',
    title: 'Which run does the release wait for?',
    story: '266',
    storyTitle: 'Release waits for a green CI run',
    sprint: null,
    holds: 'story 266 stays draft',
    assumed: null,
    created: '2026-12-07',
    // Inline markdown stays, a hard-wrapped line is joined.
    context: ['Story 266 lets a release wait for CI, and the requirement does not say for which run of [the workflow](../ci.md).'],
    options: [
      { number: 1, label: 'The run of the merge commit', text: 'what `main` is at; one more run per release.' },
      { number: 2, label: "The PR's last run", text: 'no extra run; misses a merge that breaks.' },
      { number: 3, label: 'Either, by a setting', text: '' },
    ],
    steps: [],
    expect: null,
    evidence: [],
    answer: null,
  })
  expect(look).toEqual({
    id: 'A012',
    path: 'docs/cards/A012-settings-dark.md',
    kind: 'look',
    status: 'answered',
    title: 'The settings dialog in the dark theme',
    story: '001',
    // The story is done: its title comes from done/.
    storyTitle: 'Settings dialog',
    sprint: 'S36',
    holds: null,
    assumed: null,
    created: '2026-12-06',
    context: ['AC3 of story 001 is about contrast, which no test judges.'],
    options: [],
    steps: ['Start the app with `npm run dev`', 'Open *Settings*, switch to the dark theme'],
    expect: 'every label is readable, and the Save button is not grey on grey.',
    evidence: ['docs/sprints/S36/evidence/settings-dark.png', 'docs/sprints/S36/evidence/dev.log'],
    answer: { option: null, isDone: true, note: ['The Save button is fine, but the hint under the first field is too pale.'] },
  })
})

test('a card: the option the work went on with, an older shape, and a card without frontmatter values', () => {
  // Work went on with option 2; the answer picks another one, with a note.
  const assumed = parseCard(
    'docs/asks/A020-retention.md',
    DECIDE_CARD.replace('holds: story 266 stays draft', 'holds: nothing')
      .replace('assumed: none', 'assumed: 2')
      .replace('status: open', 'status: answered')
      .concat('3. Either, by a setting\n\nDefault: the merge commit.\nName the setting `release-wait`.\n'),
  )
  expect(assumed?.holds).toBeNull()
  expect(assumed?.assumed).toBe(2)
  expect(assumed?.answer).toEqual({
    option: 3,
    isDone: false,
    note: ['Default: the merge commit. Name the setting `release-wait`.'],
  })

  // A card from before the fixed shape: no bold label, `(recommended)`, the expectation as a step.
  const old = (kind: string, task: string[]) =>
    parseCard('docs/asks/A001-x.md', ['---', `kind: ${kind}`, '---', '', '# T', '', '## Task', '', ...task, ''].join('\n'))
  expect(old('decide', ['1. CSV only (recommended): covers the users.', '2. JSON only.'])?.options).toEqual([
    { number: 1, label: 'CSV only', text: 'covers the users.' },
    { number: 2, label: 'JSON only.', text: '' },
  ])
  const steps = old('do', ['1. In `engine/`: `git push`', '2. Expect: the deploy runs through.'])
  expect(steps?.steps).toEqual(['In `engine/`: `git push`'])
  expect(steps?.expect).toBe('the deploy runs through.')
  // The id is the file's, the status open, and nothing is held or assumed.
  expect(steps).toMatchObject({ id: 'A001', status: 'open', story: null, sprint: null, holds: null, assumed: null, answer: null })
  // An unknown kind is something to do; a closed card is none.
  expect(old('ask', [])?.kind).toBe('do')
  expect(parseCard('docs/asks/A002-y.md', '---\nstatus: closed\n---\n')).toBeNull()
})

test('an answer: an option by its number, Done, or free text', () => {
  expect(parseAnswer(['', '<!-- yours -->', ''], 3)).toBeNull()
  expect(parseAnswer(['', '2. JSON only', ''], 3)).toEqual({ option: 2, isDone: false, note: [] })
  expect(parseAnswer(['2'], 3)).toEqual({ option: 2, isDone: false, note: [] })
  expect(parseAnswer(['Done.'], 0)).toEqual({ option: null, isDone: true, note: [] })
  expect(parseAnswer(['done, but the tag is missing', '', '- add it', '- push again'], 0)).toEqual({
    option: null,
    isDone: true,
    note: ['but the tag is missing', '- add it', '- push again'],
  })
  // No such option, or a `do` card: free text, the first line included.
  expect(parseAnswer(['4. something else'], 3)).toEqual({ option: null, isDone: false, note: ['4. something else'] })
  // A sentence that only starts like a choice is none.
  expect(parseAnswer(['2 things are missing'], 3)?.option).toBeNull()
  expect(parseAnswer(['Done is not possible here'], 0)?.isDone).toBe(false)
  expect(parseAnswer(['Neither: wait for', 'the partner.'], 3)).toEqual({
    option: null,
    isDone: false,
    note: ['Neither: wait for the partner.'],
  })
})

test('an answer is written into the card: the status, the lines under Answer, and nothing else', () => {
  const card = parseCard('docs/asks/A007-release-run.md', DECIDE_CARD)
  expect(card).not.toBeNull()
  if (card === null) return

  // The lines are what parseAnswer reads back; a note line cannot open a heading.
  expect(cardAnswerLines(card, { option: 2, note: ' ## but only on main \n\nand say so in the log ' })).toEqual([
    "2. The PR's last run",
    'but only on main',
    'and say so in the log',
  ])
  expect(cardAnswerLines(card, { isDone: true })).toEqual(['Done'])
  expect(cardAnswerLines(card, { text: 'Neither.\nWait for the partner.' })).toEqual(['Neither.', 'Wait for the partner.'])
  expect(cardAnswerLines(card, { option: 9 })).toEqual([])
  expect(cardAnswerLines(card, { text: '  ' })).toEqual([])

  const answered = withCardAnswer(DECIDE_CARD, cardAnswerLines(card, { option: 2, note: 'only on main' }))
  expect(answered).toBe(
    DECIDE_CARD.replace('status: open', 'status: answered').replace(
      '## Answer\n',
      "## Answer\n\n2. The PR's last run\nonly on main\n",
    ),
  )
  expect(parseCard('docs/asks/A007-release-run.md', answered ?? '')).toMatchObject({
    status: 'answered',
    answer: { option: 2, isDone: false, note: ['only on main'] },
  })
  // Taken back: the card as it was.
  expect(withoutCardAnswer(answered ?? '')).toBe(DECIDE_CARD)
  expect(withCardAnswer(DECIDE_CARD, [])).toBeNull()

  // CRLF stays CRLF, a comment on the status line stays, and an answer already there is replaced.
  expect(withCardAnswer(LOOK_CARD.replace('status: answered', 'status: open # open | answered | closed'), ['Done'])).toBe(
    LOOK_CARD.replace('status: answered', 'status: answered # open | answered | closed').replace(
      /## Answer[\s\S]*$/,
      '## Answer\r\n\r\nDone\r\n',
    ),
  )
  // A section after Answer stays where it is; a card without the heading gets one.
  expect(withCardAnswer('---\nid: A1\nstatus: open\n---\n\n# T\n\n## Answer\n\n## Log\n\nx\n', ['Done'])).toBe(
    '---\nid: A1\nstatus: answered\n---\n\n# T\n\n## Answer\n\nDone\n\n## Log\n\nx\n',
  )
  expect(withCardAnswer('---\nid: A1\n---\n\n# T', ['Done'])).toBe(
    '---\nid: A1\nstatus: answered\n---\n\n# T\n\n## Answer\n\nDone\n',
  )
  // No frontmatter: no card.
  expect(withCardAnswer('# T\n\n## Answer\n', ['Done'])).toBeNull()
})

// --- A story in full, the prototypes, and the weight of the ai-scrum files ---

// A project given as a flat map of files: the reader lists folders and walks trees from it.
function memoryProject(files: Record<string, string>, mtimes: Record<string, number> = {}): TreeReader {
  const paths = Object.keys(files)
  return {
    configDir: null,
    read: async path => files[path] ?? null,
    list: async dir => {
      const seen = new Map<string, boolean>()
      for (const path of paths) {
        if (!path.startsWith(`${dir}/`)) continue
        const rest = path.slice(dir.length + 1)
        const name = rest.split('/')[0] ?? ''
        seen.set(name, rest.includes('/'))
      }
      return [...seen].map(([name, isDir]) => ({ name, isDir }))
    },
    tree: async dir =>
      paths
        .filter(path => path.startsWith(`${dir}/`))
        .map(path => ({ path: path.slice(dir.length + 1), bytes: (files[path] ?? '').length, mtimeMs: mtimes[path] ?? 0 })),
  }
}

const FULL_STORY = [
  '---',
  'id: 042',
  'title: Dense settings rows',
  'status: in-progress',
  'kind: feature',
  'created: 2026-11-02',
  'prototypes: settings',
  '---',
  '',
  '## Requirement',
  '',
  'The settings page shows one row per option,',
  'hard-wrapped in the file.',
  '',
  'See [the prototype](../prototypes/settings/a-dense-rows.html) and `docs/prototypes/inbox/index.html`.',
  '',
  '## Acceptance Criteria',
  '',
  '<!-- Each criterion is observable. -->',
  '- [x] **AC1** — every option is one row',
  '- [ ] **AC2** — a row never wraps',
  '      below 900 px',
  '- [ ] **AC3** — <what the owner sees>',
  '',
  '## Open Questions',
  '',
  '<Leave empty. /refine fills this',
  'when something is unclear.>',
  '',
  '## Decisions (Sprint)',
  '',
  '1. Rows, not cards.',
  '',
  '## Plan',
  '',
  '### Approach',
  '',
  'Reuse the list component.',
  '',
  '```ts',
  'const rows = options.map(toRow)',
  '## not a heading',
  '```',
  '',
  '| File | Change |',
  '| --- | --- |',
  '| rows.tsx | new |',
  '',
  '## Deliverables',
  '',
  '- [x] **D1 — The row component.** One file.',
  '  - renders a label',
  '  - renders a control',
  '- [ ] D2 — the page uses it',
  '',
  '## Acceptance Tests',
  '',
  '- AC1 → unit `rows.test.ts` › "one row per option"',
  '- AC2 -> e2e settings.spec.ts',
  '',
  '## Done',
  '',
  'Rows shipped.',
  'Change type: feat',
  'Commit message: `feat(settings): dense rows`',
  '',
].join('\n')

test('a story in full: its sections as blocks, labels and boxes, the counts, and what the template left empty is gone', () => {
  const story = parseStoryDetail('docs/requirements/042-dense-rows.md', FULL_STORY)
  expect(story).toMatchObject({
    id: '042',
    title: 'Dense settings rows',
    status: 'in-progress',
    kind: 'feature',
    created: '2026-11-02',
    path: 'docs/requirements/042-dense-rows.md',
    criteriaDone: 1,
    criteriaTotal: 2,
    deliverablesDone: 1,
    deliverablesTotal: 2,
    changeType: 'feat',
    commit: 'feat(settings): dense rows',
  })
  // The placeholder-only section is gone; the others keep their order and get a key.
  expect(story.sections.map(s => s.key)).toEqual(['requirement', 'criteria', 'decisions', 'plan', 'deliverables', 'tests', 'done'])
  const blocks = (key: string) => story.sections.find(s => s.key === key)?.blocks ?? []

  // Hard-wrapped lines are one paragraph; a second paragraph is a second block.
  expect(blocks('requirement').map(b => b.text)).toEqual([
    'The settings page shows one row per option, hard-wrapped in the file.',
    'See [the prototype](../prototypes/settings/a-dense-rows.html) and `docs/prototypes/inbox/index.html`.',
  ])
  // The comment and the unfilled criterion are dropped; a wrapped item is one item.
  expect(blocks('criteria')).toEqual([
    { kind: 'item', text: 'every option is one row', depth: 0, isChecked: true, label: 'AC1', isOrdered: false },
    { kind: 'item', text: 'a row never wraps below 900 px', depth: 0, isChecked: false, label: 'AC2', isOrdered: false },
  ])
  expect(blocks('decisions')).toEqual([
    { kind: 'item', text: 'Rows, not cards.', depth: 0, isChecked: null, label: null, isOrdered: true },
  ])
  // A heading inside a section, a fence (whose `## ` line is no section) and a table as written.
  expect(blocks('plan').map(b => [b.kind, b.text])).toEqual([
    ['heading', 'Approach'],
    ['text', 'Reuse the list component.'],
    ['code', 'const rows = options.map(toRow)\n## not a heading'],
    ['code', '| File | Change |\n| --- | --- |\n| rows.tsx | new |'],
  ])
  // A label inside the bold stays outside the text; nested points keep their depth.
  expect(blocks('deliverables').map(b => [b.label, b.depth, b.isChecked, b.text])).toEqual([
    ['D1', 0, true, '**The row component.** One file.'],
    [null, 1, null, 'renders a label'],
    [null, 1, null, 'renders a control'],
    ['D2', 0, false, 'the page uses it'],
  ])
  expect(blocks('tests').map(b => [b.label, b.text])).toEqual([
    ['AC1', 'unit `rows.test.ts` › "one row per option"'],
    ['AC2', 'e2e settings.spec.ts'],
  ])
  // A `Key: value` line is a line of its own although no empty line sets it apart.
  expect(blocks('done').map(b => b.text)).toEqual(['Rows shipped.', 'Change type: feat', 'Commit message: `feat(settings): dense rows`'])

  // Deliverables without boxes have no figure: nothing says which of them is done.
  const plain = parseStoryDetail('docs/requirements/7-x.md', '## Deliverables\n\n- **D1 — one.**\n  - a part\n- **D2 — two.**\n')
  expect(plain).toMatchObject({ id: '7', title: '7-x', status: 'draft', deliverablesDone: 0, deliverablesTotal: 0, created: null })
  expect(plain.sections[0]?.blocks.map(b => [b.label, b.depth])).toEqual([['D1', 0], [null, 1], ['D2', 0]])

  // Deliverables written as paragraphs: the bold line is the deliverable, the `Key: value`
  // lines under it are its points, and a wrapped line continues the point above it.
  const paragraphs = storyBlocks([
    '**D1 — the carousel is a state machine.**',
    'New: `carousel.ts`.',
    'Accepted when: it wraps',
    'and clamps.',
    '',
    '**D2 — templates.** One file.',
    '',
    'A closing remark.',
  ])
  expect(paragraphs.map(b => [b.kind, b.label, b.depth, b.text])).toEqual([
    ['item', 'D1', 0, '**the carousel is a state machine.**'],
    ['item', null, 1, 'New: `carousel.ts`.'],
    ['item', null, 1, 'Accepted when: it wraps and clamps.'],
    ['item', 'D2', 0, '**templates.** One file.'],
    ['text', null, 0, 'A closing remark.'],
  ])

  // A record's text before its first section is a section without a title; its `# ` line is the title, not text.
  expect(markdownSections('---\ntopic: x\n---\n\n# Settings\n\nWhy this exists.\n\n## Screens\n\n- one\n').map(s => [s.title, s.blocks.length])).toEqual([
    ['', 1],
    ['Screens', 1],
  ])
  expect(storyBlocks(['- [ ] D1 — <smallest useful', '  step>', '- [ ] real'])).toMatchObject([{ text: 'real' }])
})

test('the done index: its lines, and the finished stories with whether their file is still there', async () => {
  const index = [
    '# Done',
    '',
    '- 040 — Export · S09 · CSV export works for every list.',
    '- 041 — [Import](041-import.md) · — · Imports the same format.',
    '- 039 Old line without parts',
    'not a line',
  ].join('\n')
  expect(parseDoneIndex(`${index}\n`)).toEqual([
    { id: '040', title: 'Export', sprint: 'S09', result: 'CSV export works for every list.' },
    { id: '041', title: 'Import', sprint: null, result: 'Imports the same format.' },
    { id: '039', title: 'Old line without parts', sprint: null, result: '' },
  ])
  expect(parseDoneIndex(null)).toEqual([])
  // Dashes instead of the dots, as some projects write it.
  expect(parseDoneIndex('- 021 - Quay layout - S09 - ok\n- 022 - A - B title')).toEqual([
    { id: '021', title: 'Quay layout', sprint: 'S09', result: 'ok' },
    { id: '022', title: 'A - B title', sprint: null, result: '' },
  ])
  // A wrapped line is one line; text that is not indented under a story belongs to none.
  expect(
    parseDoneIndex('# Story history\nFormat text\n  indented, but under no story\n- 050 — Wrap · S10 · First half,\n  second half\n  and the end.\n\n  loose\n- 051 — Next · — · ok'),
  ).toEqual([
    { id: '050', title: 'Wrap', sprint: 'S10', result: 'First half, second half and the end.' },
    { id: '051', title: 'Next', sprint: null, result: 'ok' },
  ])

  const r = memoryProject({
    '/p/docs/requirements/done/INDEX.md': index,
    '/p/docs/requirements/done/041-import.md': '---\nid: 041\n---\n',
    '/p/docs/requirements/done/038-never-indexed.md': '---\nid: 038\n---\n',
    '/p/docs/requirements/done/038-same-number.md': '---\nid: 038\n---\n',
    '/p/docs/requirements/050-open.md': '---\nid: 050\ntitle: Open\n---\n',
  })
  // Newest first; a file the index does not list is named by its slug.
  expect(await scanDoneStories(r, '/p')).toEqual([
    { id: '041', title: 'Import', sprint: null, result: 'Imports the same format.', hasFile: true },
    { id: '040', title: 'Export', sprint: 'S09', result: 'CSV export works for every list.', hasFile: false },
    { id: '039', title: 'Old line without parts', sprint: null, result: '', hasFile: false },
    { id: '038', title: 'never indexed', sprint: null, result: '', hasFile: true },
    { id: '038', title: 'same number', sprint: null, result: '', hasFile: true },
  ])
  // The count of finished stories covers both: every file, and a cleaned-up story by its line.
  expect((await scan(r, '/p', 0)).doneStories).toBe(5)
  // A line the index repeats is one story.
  const twice = memoryProject({ '/p/docs/requirements/done/INDEX.md': '- 7 — A · — · x\n- 007 — A again · — · y\n' })
  expect((await scanDoneStories(twice, '/p')).map(s => s.title)).toEqual(['A'])
  expect((await scan(twice, '/p', 0)).doneStories).toBe(1)
})

const PROTO_PROJECT: Record<string, string> = {
  '/p/.claude/ai-scrum.md': 'requirements-path: docs/requirements\nprototypes-path: design/prototypes\n',
  '/p/docs/requirements/042-dense-rows.md': FULL_STORY.replace(/docs\/prototypes\/inbox/g, 'design/prototypes/inbox').replace(
    '../prototypes/settings',
    '../../design/prototypes/settings',
  ),
  '/p/docs/requirements/043-other.md': '---\nid: 043\ntitle: Other\nstatus: draft\n---\n\n## Requirement\n\nNothing linked.\n',
  '/p/docs/requirements/done/INDEX.md': '- 030 — Wizard · S05 · The wizard has three steps.\n- 031 — Gone · S05 · Removed.\n',
  '/p/docs/requirements/done/030-wizard.md': '---\nid: 030\ntitle: Wizard\nstatus: done\nprototypes: wizard\n---\n',
  '/p/design/prototypes/settings/index.html': '<html><head><title>Settings  overview</title></head></html>',
  '/p/design/prototypes/settings/a-dense-rows.html': '<html><body>no title</body></html>',
  '/p/design/prototypes/settings/_x.css': 'body{}',
  '/p/design/prototypes/settings/README.md': '---\nstatus: flow-approved\nstories: [42, 99]\n---\n\n# Settings rows\n\nTwo variants.\n',
  '/p/design/prototypes/inbox/index.html': '<title>Inbox</title>',
  '/p/design/prototypes/wizard.html': '<title>Wizard</title>',
  '/p/design/prototypes/2026-11-01-onboarding.md': '---\ntopic: onboarding\nstatus: approved\nstories: [43]\n---\n\n# Onboarding flow\n',
  '/p/design/prototypes/notes.md': 'A loose note without frontmatter.',
  '/p/design/prototypes/_shared/base.css': 'body{}',
  '/p/design/prototypes/captures/shot.png': 'png',
}

test('prototypes: a folder of pages, a single page, a record without pages; a story finds its own by name, by path and by the record', async () => {
  const r = memoryProject(PROTO_PROJECT)
  const all = await scanPrototypes(r, '/p')
  expect(all.map(p => [p.id, p.title, p.entry, p.pages.length, p.doc, p.status, p.stories])).toEqual([
    ['2026-11-01-onboarding', 'Onboarding flow', null, 0, 'design/prototypes/2026-11-01-onboarding.md', 'approved', ['43']],
    ['inbox', 'inbox', 'design/prototypes/inbox/index.html', 1, null, null, []],
    ['settings', 'Settings rows', 'design/prototypes/settings/index.html', 2, 'design/prototypes/settings/README.md', 'flow-approved', ['42', '99']],
    ['wizard', 'wizard', 'design/prototypes/wizard.html', 1, null, null, []],
  ])
  // `index.html` is the entry; shared files (`_x.css`) are no pages.
  expect(all[2]?.pages.map(p => p.path)).toEqual(['design/prototypes/settings/index.html', 'design/prototypes/settings/a-dense-rows.html'])

  expect(storyPrototypeRefs(PROTO_PROJECT['/p/docs/requirements/042-dense-rows.md'] ?? '', 'design/prototypes')).toEqual(['settings', 'inbox'])
  expect(storyPrototypeRefs('---\nprototypes: [docs/prototypes/a/index.html, b.html], none\n---\n', 'docs/prototypes')).toEqual(['a', 'b'])
  expect(storyPrototypeRefs('no link, and myprototypes/x is another folder', 'docs/prototypes')).toEqual([])

  // The open story: named in its frontmatter and its text; the pages carry their real titles.
  const story = await scanStory(r, '/p', '42')
  expect(story).toMatchObject({ id: '042', path: 'docs/requirements/042-dense-rows.md', isFiled: false, sprint: null })
  expect(story?.prototypes.map(p => p.id)).toEqual(['inbox', 'settings'])
  expect(story?.prototypes[1]?.pages.map(p => p.title)).toEqual(['Settings overview', 'a-dense-rows'])
  // Linked only by the prototype's record.
  expect((await scanStory(r, '/p', '043'))?.prototypes.map(p => p.id)).toEqual(['2026-11-01-onboarding'])
  // A finished story with its file, with its line of the index.
  expect(await scanStory(r, '/p', '030')).toMatchObject({ isFiled: true, sprint: 'S05', result: 'The wizard has three steps.', prototypes: [{ id: 'wizard' }] })
  // Cleaned up: the index line is what is left.
  expect(await scanStory(r, '/p', '031')).toMatchObject({ id: '031', title: 'Gone', status: 'done', path: null, isFiled: true, sections: [], result: 'Removed.' })
  expect(await scanStory(r, '/p', '999')).toBeNull()
  expect(pageTitle('<TITLE lang="en">A\n B</TITLE>')).toBe('A B')
  expect(pageTitle('<p>none</p>')).toBeNull()
})

test('the footprint: what the folders weigh, and what of it is history that a cleanup may remove', async () => {
  const files: Record<string, string> = {
    ...PROTO_PROJECT,
    '/p/.claude/ai-scrum.md': 'prototypes-path: design/prototypes\n',
    '/p/docs/requirements/done/029-unlisted.md': 'not in the index',
    '/p/docs/sprints/S07/sprint.md': 'running',
    '/p/docs/sprints/done/S05/sprint.md': '12345',
    '/p/docs/sprints/done/S05/progress.md': '1234567',
    '/p/docs/sprints/done/S05/logs/gate.log': '123',
    '/p/docs/sprints/done/S04/review.md': 'no sprint.md here',
    '/p/docs/sprints/done/S06/sprint.md': 'the newest',
    '/p/docs/sprints/done/S06/review.md': 'read by /roadmap',
    '/p/docs/asks/A004-open.md': 'open',
    '/p/docs/asks/done/A001-first.md': '12',
    '/p/docs/asks/done/A003-last-one.md': '1234',
  }
  const at = { '/p/docs/sprints/done/S05/progress.md': 50, '/p/docs/sprints/done/S05/logs/gate.log': 70, '/p/docs/requirements/done/030-wizard.md': 30 }
  const footprint = await scanFootprint(memoryProject(files, at), '/p')

  expect(footprint.groups.map(g => [g.kind, g.files, g.historyFiles])).toEqual([
    ['stories', 5, 1],
    ['sprints', 7, 2],
    ['cards', 3, 1],
    ['prototypes', 10, 1],
  ])
  expect(footprint.files).toBe(25)
  expect(footprint.bytes).toBe(Object.entries(files).filter(([path]) => path !== '/p/.claude/ai-scrum.md').reduce((sum, [, text]) => sum + text.length, 0))

  expect(footprint.history.map(item => [item.kind, item.id, item.paths, item.files, item.at])).toEqual([
    // A finished story the index lists; the one it does not list stays, its line would be missing.
    ['stories', '030', ['docs/requirements/done/030-wizard.md'], 1, 30],
    // Everything of a finished sprint but its sprint.md, a folder as one path; a sprint without
    // sprint.md is left alone, and so is the newest finished one: `/roadmap` reads its review.
    ['sprints', 'S05', ['docs/sprints/done/S05/progress.md', 'docs/sprints/done/S05/logs'], 2, 70],
    // The closed card with the highest id stays: the next card is numbered above it.
    ['cards', 'A001', ['docs/asks/done/A001-first.md'], 1, 0],
    // `wizard` belongs to a finished story only. `settings` and `inbox` have an open story, the
    // onboarding record too, so they stay.
    ['prototypes', 'wizard', ['design/prototypes/wizard.html'], 1, 0],
  ])
  expect(footprint.history[1]?.bytes).toBe(10)
  expect(footprint.history[0]?.title).toBe('Wizard')
  expect(footprint.history[2]?.title).toBe('first')

  // A stopped prototype is history whatever it is linked to, with its record beside it.
  const stopped = await scanFootprint(
    memoryProject({
      '/p/docs/requirements/050-open.md': '---\nid: 050\nprototypes: old\n---\n',
      '/p/docs/prototypes/old/index.html': '<title>Old</title>',
      '/p/docs/prototypes/old.md': '---\nstatus: stopped\n---\n',
    }),
    '/p',
  )
  expect(stopped.history).toMatchObject([{ kind: 'prototypes', id: 'old', paths: ['docs/prototypes/old', 'docs/prototypes/old.md'], files: 2 }])

  // Nothing there: four empty groups, nothing to remove.
  const empty = await scanFootprint(memoryProject({}), '/p')
  expect(empty).toMatchObject({ files: 0, bytes: 0, history: [] })
  expect(empty.groups).toHaveLength(4)
})

// --- the intake: ideas that reach a project ---

const INTAKE_FULL = [
  '---',
  'id: idea-7f3a',
  'title: A moat around the garden',
  'status: taken',
  'source: Kingdom, the King',
  'created: 2026-12-10',
  'story: 042',
  'rank: 2',
  '---',
  '',
  'Dig a moat.',
  '',
  'Second paragraph.',
  '',
].join('\n')

test('the scanner reads the intake items with every field, by rank, and skips a malformed file with a hint', async () => {
  const files: Record<string, string> = {
    ...FILES,
    '/proj/docs/intake/idea-7f3a.md': INTAKE_FULL,
    '/proj/docs/intake/idea-0001.md': '---\nid: idea-0001\ntitle: First\nstatus: open\nsource: Kingdom\ncreated: 2026-12-09\nstory: none\n---\n\nText',
    '/proj/docs/intake/idea-0002.md': '---\nid: idea-0002\ntitle: Ranked first\nstatus: open\nrank: 1\n---\n\nText',
    '/proj/docs/intake/broken.md': 'no frontmatter at all',
    '/proj/docs/intake/odd.md': '---\nid: x\ntitle: T\nstatus: maybe\n---\n',
  }
  const names = ['idea-7f3a.md', 'idea-0001.md', 'idea-0002.md', 'broken.md', 'odd.md', 'README.md', 'notes.txt']
  const dirs = { ...DIRS, '/proj/docs/intake': names.map(name => ({ name, isDir: false })) }
  const r: Reader = { configDir: '/home/.claude', read: async p => files[p] ?? null, list: async p => dirs[p] ?? [] }
  const snap = await scan(r, '/proj', 0)

  expect(snap.intake.map(i => i.id)).toEqual(['idea-0002', 'idea-7f3a', 'idea-0001'])
  expect(snap.intake[1]).toEqual({
    id: 'idea-7f3a',
    path: 'docs/intake/idea-7f3a.md',
    title: 'A moat around the garden',
    status: 'taken',
    source: 'Kingdom, the King',
    created: '2026-12-10',
    story: '042',
    storyIds: ['042'],
    stories: [{ id: '042', title: '042', status: 'unknown', sprint: null, doneOn: null }],
    rank: 2,
    column: 'bereit',
    text: 'Dig a moat.\n\nSecond paragraph.',
  })
  expect(snap.intake[2]).toMatchObject({ story: null, rank: null, status: 'open', text: 'Text' })
  expect(snap.intakeSkipped).toHaveLength(2)
  expect(snap.intakeSkipped.join('\n')).toContain('docs/intake/broken.md')
  expect(snap.intakeSkipped.join('\n')).toContain('status must be')
  expect(snap.intakeFolder).toBe('docs/intake')
  expect(snap.intakeKnown).toBe(true)
})

test('a project without the intake folder scans as before, and intake-path moves the folder', async () => {
  const snap = await scan(reader, '/proj', 0)
  expect(snap.intake).toEqual([])
  expect(snap.intakeSkipped).toEqual([])

  const files: Record<string, string> = {
    ...FILES,
    '/proj/.claude/ai-scrum.md': `${FILES['/proj/.claude/ai-scrum.md']}\nintake-path: ideas/`,
    '/proj/ideas/a.md': '---\nid: a\ntitle: A\nstatus: open\n---\n',
  }
  const r: Reader = {
    configDir: '/home/.claude',
    read: async p => files[p] ?? null,
    list: async p => (p === '/proj/ideas' ? [{ name: 'a.md', isDir: false }] : (DIRS[p] ?? [])),
  }
  const moved = await scan(r, '/proj', 0)
  expect(moved.intake.map(i => i.id)).toEqual(['a'])
  expect(moved.intakeFolder).toBe('ideas')
  // No README in the folder: this project's ai-scrum does not know the intake yet.
  expect(moved.intakeKnown).toBe(false)
  expect(snap.intakeKnown).toBe(false)
})

test('intakeFile writes the sender\'s order as a rank line only when it is a place from 1', () => {
  const idea = { id: 'idea-1', title: 'T', text: 'x', source: 'Kingdom', created: '2026-12-10' }
  expect(intakeFile({ ...idea, rank: 3 }).text).toContain('\nrank: 3\n')
  expect(parseIntake('p.md', intakeFile({ ...idea, rank: 3 }).text)).toMatchObject({ rank: 3, status: 'open' })
  for (const rank of [undefined, 0, -1, 1.5, Number.NaN]) expect(intakeFile({ ...idea, rank }).text).not.toContain('rank:')
})

test('intakeFile: the same idea id is the same file name, the text parses back, a hostile id is safe', () => {
  const idea = { id: 'idea-7f3a', title: 'A moat', text: 'Dig.\r\nDeep.', source: 'Kingdom', created: '2026-12-10' }
  const one = intakeFile(idea)
  expect(one.name).toBe('idea-7f3a.md')
  expect(intakeFile({ ...idea, title: 'Another title', text: 'x' }).name).toBe(one.name)
  expect(parseIntake(`docs/intake/${one.name}`, one.text)).toMatchObject({
    id: 'idea-7f3a',
    title: 'A moat',
    status: 'open',
    source: 'Kingdom',
    created: '2026-12-10',
    story: null,
    rank: null,
    text: 'Dig.\nDeep.',
  })

  for (const id of ['../../etc/passwd', '..', 'a/b', 'a\\b', '', 'README', 'C:\\x', 'idea\n---\nstatus: dropped', '\u0000x']) {
    const { name } = intakeFile({ ...idea, id })
    expect(name).toMatch(/^[a-z0-9][a-z0-9-]*\.md$/)
    expect(name).not.toMatch(/readme/i)
    expect(name).not.toContain('..')
  }
  expect(intakeFile({ ...idea, id: 'Idea-1' }).name).not.toBe(intakeFile({ ...idea, id: 'idea-1' }).name)
  expect(intakeFile({ ...idea, id: 'con' }).name).not.toBe('con.md')
  expect(typeof parseIntake('p.md', '---\nid: a\ntitle: T\nstatus: open\n\ntext')).toBe('string')
  // Two ids the slug would merge stay two files.
  expect(intakeFile({ ...idea, id: 'a/b' }).name).not.toBe(intakeFile({ ...idea, id: 'a-b' }).name)

  const hostile = intakeFile({
    id: 'x',
    title: 'Line one\nstatus: dropped # C# and #hash',
    text: 'body',
    source: 'a\n---\nrank: 1',
    created: 'not a date\nstory: 9',
  })
  const item = parseIntake('p.md', hostile.text)
  expect(typeof item).toBe('object')
  expect(item).toMatchObject({ status: 'open', story: null, rank: null, text: 'body' })
})

// --- what became of an idea: its stories and the project's last release ---

const intakeOf = (id: string, story: string) => `---\nid: ${id}\ntitle: Idea ${id}\nstatus: taken\nstory: ${story}\n---\n\nText`
const sprintOf = (id: string, status: string, ids: string[]) =>
  `---\nsprint: ${id}\nstatus: ${status}\n---\n\n# Sprint ${id} — x\n\n## Stories\n\n${ids.map(i => `- [x] ${i} — s${i}`).join('\n')}\n`

// The base project plus an intake, done stories and done sprints; every read is recorded.
function ideaProject(files: Record<string, string>, dirs: Record<string, { name: string; isDir: boolean; mtimeMs?: number }[]>) {
  const all: Record<string, string> = { ...FILES, ...files }
  const listing = { ...DIRS, ...dirs }
  const reads: string[] = []
  const r: Reader = {
    configDir: '/home/.claude',
    read: async p => {
      reads.push(p)
      return all[p] ?? null
    },
    list: async p => listing[p] ?? [],
  }
  return { r, reads }
}

const entries = (names: string[], isDir = false) => names.map(name => ({ name, isDir }))

test('an intake item names every story cut from it, one or several', () => {
  expect(parseIntake('p.md', intakeOf('a', '612, 615'))).toMatchObject({ story: '612', storyIds: ['612', '615'], stories: [] })
  expect(parseIntake('p.md', intakeOf('a', '042'))).toMatchObject({ story: '042', storyIds: ['042'] })
  expect(parseIntake('p.md', intakeOf('a', '612,615 # a comment'))).toMatchObject({ storyIds: ['612', '615'] })
  expect(parseIntake('p.md', intakeOf('a', 'none'))).toMatchObject({ story: null, storyIds: [] })
  expect(parseIntake('p.md', '---\nid: a\ntitle: A\nstatus: open\n---\n')).toMatchObject({ story: null, storyIds: [] })
})

test("the scanner reads each intake item's stories with status and sprint: open, done and only indexed", async () => {
  const { r } = ideaProject(
    {
      '/proj/docs/intake/moat.md': intakeOf('moat', '0266, 305, 310, 999'),
      '/proj/docs/intake/sign.md': intakeOf('sign', '280'),
      // A file in done/ is done, whatever its frontmatter still says.
      '/proj/docs/requirements/done/310-moat.md': '---\nid: 310\ntitle: Dig the moat\nstatus: in-progress\n---\n',
      '/proj/docs/requirements/done/INDEX.md': '- 305 — Drawbridge · S01 · ok\n- 310 — Moat (index) · — · ok\n',
      '/proj/docs/sprints/done/S01/sprint.md': sprintOf('S01', 'done', ['305']),
      '/proj/docs/sprints/done/S02/sprint.md': sprintOf('S02', 'done', ['0310']),
    },
    {
      '/proj/docs/intake': entries(['moat.md', 'sign.md']),
      '/proj/docs/requirements/done': entries(['310-moat.md', 'INDEX.md']),
    },
  )
  const snap = await scan(r, '/proj', 0)
  const moat = snap.intake.find(i => i.id === 'moat')!
  expect(moat.stories).toEqual([
    { id: '266', title: 'Release waits for a green CI run', status: 'draft', sprint: 'S36', doneOn: null },
    { id: '305', title: 'Drawbridge', status: 'done', sprint: 'S01', doneOn: null },
    // No sprint slot in its index line: the done sprint whose list names it.
    { id: '310', title: 'Dig the moat', status: 'done', sprint: 'S02', doneOn: null },
    { id: '999', title: '999', status: 'unknown', sprint: null, doneOn: null },
  ])
  expect(snap.intake.find(i => i.id === 'sign')!.stories).toEqual([
    { id: '280', title: 'Installer signs the binary', status: 'ready', sprint: null, doneOn: null },
  ])
})

test("a story's done moment is its done sprint's last progress line, and none without a sprint or while the sprint runs", async () => {
  expect(sprintDoneOn('- 2026-11-01 09:00 · S02 · sprint · started\n- 2026-11-03 17:45 · S02 · review · done\n- 09:00:01 · x\n')).toBe('2026-11-03T17:45')
  expect(sprintDoneOn('- 2026-11-01T09:00:00 · started\n')).toBe('2026-11-01T09:00')
  expect(sprintDoneOn('- 09:52:01 · 266 · build · started\n')).toBeNull()
  expect(sprintDoneOn('')).toBeNull()

  const { r, reads } = ideaProject(
    {
      '/proj/docs/intake/moat.md': intakeOf('moat', '305, 306, 268, 281'),
      '/proj/docs/requirements/done/INDEX.md': '- 305 — Drawbridge · S2 · ok\n- 306 — Gate · — · ok\n- 268 — Tower · S36 · ok\n',
      '/proj/docs/requirements/281-flag.md': '---\nid: 281\ntitle: Flag on the tower\nstatus: done\n---\n',
      '/proj/docs/sprints/done/S02/sprint.md': sprintOf('S02', 'done', ['305']),
      '/proj/docs/sprints/done/S02/progress.md': '- 2026-11-01 09:00 · S02 · sprint · started\n- 2026-11-03 17:45 · S02 · review · done\n',
      '/proj/docs/sprints/done/S01/progress.md': '- 2026-10-01 09:00 · S01 · review · done\n',
      // Done, but not yet moved to done/.
      '/proj/docs/sprints/S37/sprint.md': sprintOf('S37', 'done', ['281']),
      '/proj/docs/sprints/S37/progress.md': '- 2026-12-01 10:00 · S37 · build · started\n- 2026-12-02 16:30 · S37 · review · done\n',
      '/proj/docs/sprints/S36/progress.md': '- 2026-12-09 09:00 · 268 · story · done\n',
    },
    {
      '/proj/docs/intake': entries(['moat.md']),
      '/proj/docs/requirements': [...DIRS['/proj/docs/requirements']!, { name: '281-flag.md', isDir: false }],
      '/proj/docs/sprints': [...DIRS['/proj/docs/sprints']!, { name: 'S37', isDir: true }],
    },
  )
  const snap = await scan(r, '/proj', 0)
  expect(snap.intake[0]!.stories.map(s => [s.id, s.sprint, s.doneOn])).toEqual([
    ['305', 'S2', '2026-11-03T17:45'],
    // Built without a sprint: no done date.
    ['306', null, null],
    // Its sprint S36 still runs.
    ['268', 'S36', null],
    ['281', 'S37', '2026-12-02T16:30'],
  ])
  // Only the progress of the done sprints a story names is read, never every done sprint's.
  expect(reads.filter(p => /\/done\/S\d+\/progress\.md$/.test(p))).toEqual(['/proj/docs/sprints/done/S02/progress.md'])
})

test('the last release is the topmost version heading of the changelog, a tagged one in version-section style, and none without one', async () => {
  const keep = '# Changelog\n\n## Unreleased\n\n- x\n\n## 0.22.0 — 2026-12-10\n\n- y\n\n## 0.21.0 — 2026-12-01\n'
  expect(parseLastRelease(keep, null, [])).toEqual({ version: '0.22.0', date: '2026-12-10' })
  expect(parseLastRelease('# Changelog\n\n## [Unreleased]\n\n## [1.2.0] - 2026-11-30\n', 'unreleased', [])).toEqual({ version: '1.2.0', date: '2026-11-30' })
  // A heading without a date has none: never the date of an older release.
  expect(parseLastRelease('### v4.18.0\n\n## 4.17.0 — 2026-01-01\n', null, [])).toEqual({ version: '4.18.0', date: null })
  expect(parseLastRelease('```\n## 9.9.9 — 2026-01-01\n```\n## 1.0.0\n', null, [])).toEqual({ version: '1.0.0', date: null })
  expect(parseLastRelease('# Changelog\n\n## Unreleased\n\n- x\n', null, [])).toBeNull()
  // In version-section style the open block is a version heading too: only a tagged one is released.
  const sections = '# Changelog\n\n## 1.3.0 — 2026-12-11\n\n- open\n\n## 1.2.0 — 2026-12-01\n'
  expect(parseLastRelease(sections, 'version-section', ['v1.2.0'])).toEqual({ version: '1.2.0', date: '2026-12-01' })
  expect(parseLastRelease(sections, 'version-section', ['1.3.0', 'v1.2.0'])).toEqual({ version: '1.3.0', date: '2026-12-11' })
  expect(parseLastRelease(sections, 'version-section', [])).toBeNull()
  // A heading with a clock time keeps it, so a sprint done after a release of the same day is not in it.
  expect(parseLastRelease('## Unreleased\n\n## 0.26.0 — 2026-12-13 18:05\n', null, [])).toEqual({ version: '0.26.0', date: '2026-12-13T18:05' })

  // The base project has no changelog.
  expect((await scan(reader, '/proj', 0)).lastRelease).toBeNull()
  const profile = FILES['/proj/.claude/ai-scrum.md']!
  const withoutKey = ideaProject({ '/proj/CHANGELOG.md': keep }, {})
  expect((await scan(withoutKey.r, '/proj', 0)).lastRelease).toEqual({ version: '0.22.0', date: '2026-12-10' })
  const none = ideaProject({ '/proj/CHANGELOG.md': keep, '/proj/.claude/ai-scrum.md': `${profile}\nchangelog-path: none` }, {})
  expect((await scan(none.r, '/proj', 0)).lastRelease).toBeNull()
  const tagged = ideaProject(
    {
      '/proj/docs/version.md': sections,
      '/proj/.claude/ai-scrum.md': `${profile}\nchangelog-path: docs/version.md <!-- user-facing -->\nchangelog-style: version-section`,
      '/proj/.git/packed-refs': '# pack-refs with: peeled\nabc123 refs/tags/v1.2.0\n^def456\nabc124 refs/heads/old\n',
    },
    {},
  )
  expect((await scan(tagged.r, '/proj', 0)).lastRelease).toEqual({ version: '1.2.0', date: '2026-12-01' })
  const loose = ideaProject(
    {
      '/proj/docs/version.md': sections,
      '/proj/.claude/ai-scrum.md': `${profile}\nchangelog-path: docs/version.md\nchangelog-style: version-section`,
    },
    { '/proj/.git/refs/tags': entries(['1.3.0']) },
  )
  expect((await scan(loose.r, '/proj', 0)).lastRelease).toEqual({ version: '1.3.0', date: '2026-12-11' })

  // A day-only heading takes the clock time of its loose tag file when that file was written the same day.
  const cut = new Date(2026, 11, 10, 10, 31, 24).getTime()
  const clocked = ideaProject({ '/proj/CHANGELOG.md': keep }, { '/proj/.git/refs/tags': [{ name: 'v0.22.0', isDir: false, mtimeMs: cut }] })
  expect((await scan(clocked.r, '/proj', 0)).lastRelease).toEqual({ version: '0.22.0', date: '2026-12-10T10:31' })
  const later = ideaProject(
    { '/proj/CHANGELOG.md': keep },
    { '/proj/.git/refs/tags': [{ name: 'v0.22.0', isDir: false, mtimeMs: new Date(2026, 11, 12, 8, 0).getTime() }] },
  )
  expect((await scan(later.r, '/proj', 0)).lastRelease).toEqual({ version: '0.22.0', date: '2026-12-10' })
})

// --- the friction notes ---

const FRICTION_FILE = [
  '# Friction',
  '',
  'Prose in the head is no note.',
  '- 2026-12-01 · /build · 601 · slow test run → run only the changed tests · cause: workflow',
  '- 2026-12-02 · /sprint · S89 · gate failed late → run the gate first',
  '- 2026-12-03 · /refine · - · unclear story → ask earlier · cause: project',
  '- 2026-12-04 · /build · 602 · a → b',
  '- 2026-12-05 · /build · 603 · c → d · cause: tech-rules',
  '- 2026-12-06 · /build · 604 · e → f',
  '- 2026-12-07 · /build · 605 · malformed line without an arrow',
  '- 2026-12-08 · /build · 606 · g → h',
  '',
  'Example:',
  '```',
  '- 2026-01-15 · /build · 042 · an example inside a fence → is no note · cause: project',
  '```',
].join('\n')

test('the scanner counts the friction notes and returns the newest first', async () => {
  const files: Record<string, string> = { ...FILES, '/proj/docs/friction.md': FRICTION_FILE }
  const r: Reader = { configDir: '/home/.claude', read: async p => files[p] ?? null, list: async p => DIRS[p] ?? [] }
  const snap = await scan(r, '/proj', 0)
  // The malformed line, the head and the fenced example are not counted.
  expect(snap.friction.count).toBe(7)
  expect(snap.friction.recent.map(n => n.date)).toEqual(['2026-12-08', '2026-12-06', '2026-12-05', '2026-12-04', '2026-12-03'])
  expect(snap.friction.recent[2]).toEqual({ date: '2026-12-05', command: 'build', ref: '603', cost: 'c', avoid: 'd', cause: 'tech-rules' })
  expect(snap.friction.recent[4]).toEqual({ date: '2026-12-03', command: 'refine', ref: '-', cost: 'unclear story', avoid: 'ask earlier', cause: 'project' })
  expect(snap.friction.recent[0]!.cause).toBeNull()
  expect(parseFrictionLine('- 2026-12-01 · /build · 601 · x → y · cause: other')).toBeNull()
  expect(parseFrictionLine('- 2026-13-45 · /build · 601 · x → y')).toBeNull()
  expect(parseFrictionLine('- 2026-12-02 · /sprint · S89 · gate failed late → run the gate first')).toMatchObject({ command: 'sprint', cause: null })
})

test('a project without a friction file scans as before, and friction-path moves the file', async () => {
  const snap = await scan(reader, '/proj', 0)
  expect(snap.friction).toEqual({ count: 0, recent: [] })

  const files: Record<string, string> = {
    ...FILES,
    '/proj/.claude/ai-scrum.md': `${FILES['/proj/.claude/ai-scrum.md']}\nfriction-path: notes/f.md`,
    '/proj/notes/f.md': '- 2026-12-02 · /build · 1 · a → b',
    '/proj/docs/friction.md': '- 2026-12-01 · /build · 2 · c → d',
  }
  const r: Reader = { configDir: '/home/.claude', read: async p => files[p] ?? null, list: async p => DIRS[p] ?? [] }
  const moved = await scan(r, '/proj', 0)
  expect(moved.friction.count).toBe(1)
  expect(moved.friction.recent[0]!.ref).toBe('1')
})

// --- the idea files of a project ---

test('reads an idea file with and without frontmatter', async () => {
  const files: Record<string, string> = {
    ...FILES,
    '/proj/.claude/ai-scrum.md': `${FILES['/proj/.claude/ai-scrum.md']}\nideas-path: docs/ideas`,
    '/proj/docs/ideas/moat.md':
      '---\ntitle: Moat\nsummary: Dig it\ncreated: 2026-12-01\nstories: [042, 99]\nintake: idee-12\n---\n\n# Ignored\n\nBody',
    '/proj/docs/ideas/plain.md':
      '# Idea: A bridge\n\nState: open, 2026-11-20\n\nA bridge over\nthe moat.\n\nMore.',
    '/proj/docs/ideas/ORDER.md': 'order',
    '/proj/docs/ideas/README.md': 'readme',
  }
  const names = ['moat.md', 'plain.md', 'ORDER.md', 'README.md'].map(name => ({ name, isDir: false }))
  const r: Reader = {
    configDir: '/home/.claude',
    read: async p => files[p] ?? null,
    list: async p => (p === '/proj/docs/ideas' ? [...names, { name: 'sub', isDir: true }] : (DIRS[p] ?? [])),
  }
  const snap = await scan(r, '/proj', 0)
  expect(snap.ideas.map(i => i.id)).toEqual(['moat', 'plain'])
  expect(snap.ideas[0]).toMatchObject({ title: 'Moat', summary: 'Dig it', date: '2026-12-01', intake: 'idee-12' })
  expect(snap.ideas[0]!.stories.map(s => s.id)).toEqual(['042', '99'])
  expect(snap.ideas[1]).toEqual({
    id: 'plain',
    title: 'A bridge',
    summary: 'A bridge over the moat.',
    date: '2026-11-20',
    stories: [],
    intake: null,
    column: null,
  })
  expect(snap.ideasSkipped).toEqual([])
})

test('an idea file the contract cannot name is skipped, not reported', async () => {
  const files: Record<string, string> = {
    ...FILES,
    '/proj/.claude/ai-scrum.md': `${FILES['/proj/.claude/ai-scrum.md']}\nideas-path: docs/ideas`,
    '/proj/docs/ideas/ok-1.md': '# Fine',
    '/proj/docs/ideas/Big Idea.md': '# Not fine',
  }
  const r: Reader = {
    configDir: '/home/.claude',
    read: async p => files[p] ?? null,
    list: async p => (p === '/proj/docs/ideas' ? ['ok-1.md', 'Big Idea.md'].map(name => ({ name, isDir: false })) : (DIRS[p] ?? [])),
  }
  const snap = await scan(r, '/proj', 0)
  expect(snap.ideas.map(i => i.id)).toEqual(['ok-1'])
  expect(snap.ideasSkipped).toEqual(['Big Idea.md'])
})

for (const value of ['/etc', 'C:/x', '..', 'docs/../../x']) test(`an ideas-path of ${value} is treated as unset`, async () => {
  const files: Record<string, string> = {
    ...FILES,
    '/proj/.claude/ai-scrum.md': `${FILES['/proj/.claude/ai-scrum.md']}\nideas-path: ${value}`,
  }
  const listed: string[] = []
  const r: Reader = {
    configDir: '/home/.claude',
    read: async p => files[p] ?? null,
    list: async p => (listed.push(p), DIRS[p] ?? []),
  }
  const snap = await scan(r, '/proj', 0)
  expect(snap.ideas).toEqual([])
  expect(snap.ideasFolder).toBeNull()
  expect(listed.some(p => p.includes('etc') || p.includes('..'))).toBe(false)
})

test('a project without ideas-path has no ideas', async () => {
  const snap = await scan(reader, '/proj', 0)
  expect(snap.ideas).toEqual([])
  expect(snap.ideasSkipped).toEqual([])
})

// --- the column of a card ---

const COLUMN_IDEA = { id: 'idea-1', title: 'T', text: 'x', source: 'Kingdom', created: '2026-12-10' }
const withColumn = (column: string | null) =>
  `---\nid: i\ntitle: T\nstatus: open\n${column === null ? '' : `column: ${column}\n`}---\n\nText`

test('an intake item without a column reads as bereit, a column other than konzept or bereit skips the file, and intakeFile writes the column it is given', () => {
  expect(parseIntake('p.md', withColumn(null))).toMatchObject({ column: 'bereit' })
  expect(parseIntake('p.md', withColumn('KONZEPT'))).toMatchObject({ column: 'konzept' })
  expect(parseIntake('p.md', withColumn('later'))).toBe('p.md: column must be konzept or bereit')
  expect(intakeFile(COLUMN_IDEA).text).not.toContain('column:')
  for (const column of ['konzept', 'bereit'] as const) {
    const { text } = intakeFile({ ...COLUMN_IDEA, column, rank: 2 })
    expect(parseIntake('p.md', text)).toMatchObject({ column, rank: 2 })
    expect(text.indexOf('column:')).toBeGreaterThan(text.indexOf('story:'))
    expect(text.indexOf('column:')).toBeLessThan(text.indexOf('rank:'))
  }
})

test('the scanner returns each intake item\'s column: konzept, bereit, and bereit without the field', async () => {
  const files: Record<string, string> = {
    ...FILES,
    '/proj/docs/intake/a.md': withColumn('konzept').replace('id: i', 'id: a'),
    '/proj/docs/intake/b.md': withColumn('bereit').replace('id: i', 'id: b'),
    '/proj/docs/intake/c.md': withColumn(null).replace('id: i', 'id: c'),
  }
  const r: Reader = {
    configDir: '/home/.claude',
    read: async p => files[p] ?? null,
    list: async p => (p === '/proj/docs/intake' ? ['a.md', 'b.md', 'c.md'].map(name => ({ name, isDir: false })) : (DIRS[p] ?? [])),
  }
  const snap = await scan(r, '/proj', 0)
  expect(Object.fromEntries(snap.intake.map(i => [i.id, i.column]))).toEqual({ a: 'konzept', b: 'bereit', c: 'bereit' })
})

test('withIntakeColumn replaces or inserts the column line and nothing else', () => {
  const body = '\nBody\n---\ncolumn: bereit\n'
  expect(withIntakeColumn(`---\nid: i\ncolumn: bereit # why\nrank: 1\n---\n${body}`, 'konzept')).toBe(
    `---\nid: i\ncolumn: konzept # why\nrank: 1\n---\n${body}`,
  )
  expect(withIntakeColumn(`---\r\nid: i\r\nrank: 1\r\n---\r\n${body}`, 'konzept')).toBe(
    `---\r\nid: i\r\nrank: 1\r\ncolumn: konzept\r\n---\r\n${body}`,
  )
  expect(withIntakeColumn(`---\nid: i\n---\n${body}`, 'bereit')).toBe(`---\nid: i\ncolumn: bereit\n---\n${body}`)
  for (const text of ['no frontmatter\ncolumn: bereit', '---\nid: i\ncolumn: bereit\n']) {
    expect(withIntakeColumn(text, 'konzept')).toBe(text)
  }
})

test('ORDER.md names each idea\'s column in its section and the scanner returns it; an old file or an idea not named has none', async () => {
  const entries = [
    { id: 'old', column: null },
    { id: 'b1', column: 'bereit' as const },
    { id: 'k1', column: 'konzept' as const },
    { id: 'b2', column: 'bereit' as const },
  ]
  const text = orderText(entries)
  expect(text.indexOf('## Bereit')).toBeLessThan(text.indexOf('## Konzept'))
  expect(text).not.toContain('## Offen')
  expect(text).toMatch(/\n1\. old\n/)
  expect(text).toMatch(/\n4\. k1\n/)
  expect(parseOrder(text)).toEqual([entries[0], entries[1], entries[3], entries[2]])
  expect(parseOrder('1. a\n2. b\n')).toEqual([{ id: 'a', column: null }, { id: 'b', column: null }])
  expect(parseOrder('## KONZEPT\n\n1. a\n## Offen\n2. b')).toEqual([{ id: 'a', column: 'konzept' }, { id: 'b', column: 'offen' }])

  const scanWith = async (order: string | null) => {
    const files: Record<string, string> = {
      ...FILES,
      '/proj/.claude/ai-scrum.md': `${FILES['/proj/.claude/ai-scrum.md']}\nideas-path: docs/ideas`,
      '/proj/docs/ideas/a.md': '# Idea: A\n',
      '/proj/docs/ideas/b.md': '# Idea: B\n',
      '/proj/docs/ideas/c.md': '# Idea: C\n',
      ...(order === null ? {} : { '/proj/docs/ideas/ORDER.md': order }),
    }
    const r: Reader = {
      configDir: '/home/.claude',
      read: async p => files[p] ?? null,
      list: async p => (p === '/proj/docs/ideas' ? ['a.md', 'b.md', 'c.md', 'ORDER.md'].map(name => ({ name, isDir: false })) : (DIRS[p] ?? [])),
    }
    return Object.fromEntries((await scan(r, '/proj', 0)).ideas.map(i => [i.id, i.column]))
  }
  expect(await scanWith(orderText([{ id: 'a', column: 'konzept' }, { id: 'b', column: 'offen' }]))).toEqual({ a: 'konzept', b: 'offen', c: null })
  expect(await scanWith('# Order\n\n1. a\n2. b\n')).toEqual({ a: null, b: null, c: null })
  expect(await scanWith(null)).toEqual({ a: null, b: null, c: null })
})

const planText = (head: string, body: string) =>
  `---\ncard: ${head}\nsource: intake\nchoice: stories\nphase: none\nconcept: none\nplanned: 2026-12-12\n---\n\n# Moat\n\n${body}`

const scanPlans = async (files: Record<string, string>) => {
  const dir = '/proj/docs/intake/plans'
  const dirs = { ...DIRS, [dir]: Object.keys(files).map(p => ({ name: p.slice(dir.length + 1), isDir: false })) }
  const r: Reader = { configDir: '/home/.claude', read: async p => files[p] ?? FILES[p] ?? null, list: async p => dirs[p] ?? [] }
  return scan(r, '/proj', 0)
}

test('scan returns the plan result of a card planned as stories', async () => {
  const snap = await scanPlans({
    '/proj/docs/intake/plans/idea-7f3a.md': planText(
      'idea-7f3a',
      '## Why\nA moat keeps the rabbits out.\n\n## Stories\n- 671 · Dig the moat · The ground gets a ditch.\n- 672 · Fill it · Water flows in.\n\n## Phases\nnone\n\n## Assumptions\n- none\n',
    ),
    '/proj/docs/intake/plans/README.md': 'not a plan',
  })
  expect(snap.plansSkipped).toEqual([])
  expect(snap.asksFolder).toBe('docs/asks')
  expect(snap.plans).toEqual([
    {
      card: 'idea-7f3a',
      from: 'intake',
      path: 'docs/intake/plans/idea-7f3a.md',
      choice: 'stories',
      why: 'A moat keeps the rabbits out.',
      concept: null,
      planned: '2026-12-12',
      stories: [
        { id: '671', title: 'Dig the moat', sentence: 'The ground gets a ditch.' },
        { id: '672', title: 'Fill it', sentence: 'Water flows in.' },
      ],
      phases: [],
      assumptions: [],
      questions: [],
    },
  ])
})

test('scan returns the plan result of a card planned as a concept, with its phases and path', async () => {
  const text =
    '---\ncard: garden\nsource: idea\nchoice: concept\nphase: 2 # first slice\nconcept: docs/concepts/garden.md\nplanned: 2026-12-13\n---\n\n# Garden\n\n## Why\nOne garden.\n\n## Phases\n- 1 · Beds · Dig beds.\n- 2 · Paths · Lay paths, then lamps.\n\n## Assumptions\n- Soil is fine\n\n## Open Questions\n- Which flowers? → A034\n- Budget?\n'
  const snap = await scanPlans({ '/proj/docs/intake/plans/garden.md': text, '/proj/docs/intake/plans/old.md': planText('old', '## Why\nOld.\n') })
  expect(snap.plans.map(p => p.card)).toEqual(['garden', 'old'])
  expect(snap.plans[0]).toMatchObject({
    from: 'idea',
    choice: 'concept',
    concept: 'docs/concepts/garden.md',
    stories: [],
    phases: [
      { number: 1, title: 'Beds', text: 'Dig beds.' },
      { number: 2, title: 'Paths', text: 'Lay paths, then lamps.' },
    ],
    assumptions: ['Soil is fine'],
    questions: [
      { text: 'Which flowers?', card: 'A034' },
      { text: 'Budget?', card: null },
    ],
  })
})

test('a malformed plan file is skipped with a hint and the scan goes on', async () => {
  const ok = planText('good', '## Why\nFine.\n')
  const snap = await scanPlans({
    '/proj/docs/intake/plans/good.md': ok,
    '/proj/docs/intake/plans/nocard.md': ok.replace('card: good\n', ''),
    '/proj/docs/intake/plans/badsource.md': ok.replace('source: intake', 'source: mail'),
    '/proj/docs/intake/plans/badchoice.md': ok.replace('choice: stories', 'choice: both'),
    '/proj/docs/intake/plans/nowhy.md': planText('nowhy', '## Stories\nnone\n'),
    '/proj/docs/intake/plans/noconcept.md': ok.replace('choice: stories', 'choice: concept'),
    '/proj/docs/intake/plans/badstory.md': planText('badstory', '## Why\nX.\n\n## Stories\n- Dig · no id\n'),
    '/proj/docs/intake/plans/badphase.md': planText('badphase', '## Why\nX.\n\n## Phases\n- 1 · only title\n'),
  })
  expect(snap.plans.map(p => p.card)).toEqual(['good'])
  expect(snap.plansSkipped).toHaveLength(7)
  expect(snap.plansSkipped.join('\n')).toContain('docs/intake/plans/nocard.md')
})

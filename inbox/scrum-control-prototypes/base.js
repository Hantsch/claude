// Scrum Control inbox prototypes: the sample cards, an in-memory store and the rendering both
// variants share. Nothing is read from or written to disk: "answering" only changes the store,
// and a reload brings the sample data back.
//
// The cards are kept as the markdown files ai-scrum writes (docs/asks/A<NNN>-<slug>.md, format:
// plugins/ai-scrum/templates/asks-readme.md) and parsed here, so the prototype shows what the
// format gives today. Where it has to guess, the comment says "guess".

const SC = (() => {
  'use strict'

  const TODAY = '2026-12-07'

  // Not in the card: the app knows a story's title from the project's story files.
  const STORY_TITLES = {
    'Hantsch-MMO/118': 'Trading between players',
    'Hantsch-MMO/112': 'Minimap with quest markers',
    'claude/031': 'scan.ts reads the cards',
    'claude/026': 'Setup summary',
    'wow-market/064': 'Hourly price snapshots',
  }

  // `uncommitted` is not in the card either: the app would take it from git status.
  const FILES = [
    {
      project: 'Hantsch-MMO',
      path: 'docs/asks/A031-inventory-owner.md',
      md: [
        '---',
        'id: A031',
        'kind: decide',
        'status: open',
        'story: 118',
        'sprint: S03',
        'holds: story 118 stays blocked',
        'created: 2026-12-05',
        '---',
        '',
        '# Who owns the inventory: the server or the client?',
        '',
        '## Context',
        '',
        'Story 118 adds trading between players. Who owns the inventory decides how every later',
        'item story is built, and it is costly to change once items exist. The build stopped at',
        'this point.',
        '',
        '## Task',
        '',
        '1. The server owns it (recommended): a modified client cannot duplicate items; every move costs one round trip.',
        '2. The client owns it, the server checks on trade: faster to build; a forged inventory shows only when it is traded.',
        '3. Split, equipment on the server and the bag on the client: two code paths to keep in step.',
        '',
        '## Evidence',
        '',
        'none',
        '',
        '## Answer',
        '',
      ],
    },
    {
      project: 'claude',
      path: 'docs/asks/A012-scan-closed-cards.md',
      md: [
        '---',
        'id: A012',
        'kind: decide',
        'status: open',
        'story: 031',
        'sprint: none',
        'holds: story 031 stays draft',
        'created: 2026-12-06',
        '---',
        '',
        '# Does scan.ts read closed cards too?',
        '',
        '## Context',
        '',
        'Story 031 lets `scan.ts` read the cards for the mod and the app. Both build on the state',
        'contract in `types/index.d.ts`, so its shape is hard to change later. The story stays',
        'draft until this is settled.',
        '',
        '## Task',
        '',
        '1. Open and answered cards only (recommended): the scan stays fast; the history is read on demand.',
        '2. Closed cards too: one call for everything; the scan slows as `done/` grows.',
        '',
        '## Evidence',
        '',
        'none',
        '',
        '## Answer',
        '',
      ],
    },
    {
      project: 'Hantsch-MMO',
      path: 'docs/asks/A027-staging-db-secret.md',
      md: [
        '---',
        'id: A027',
        'kind: do',
        'status: open',
        'story: none',
        'sprint: none',
        'holds: nothing',
        'created: 2026-11-30',
        '---',
        '',
        '# Add the staging database password to the CI secrets',
        '',
        '## Context',
        '',
        'The staging deploy reads `STAGING_DB_PASSWORD`, and the secret is not set. Only you have',
        'the value. Until then the deploy job is skipped; nothing else waits for it.',
        '',
        '## Task',
        '',
        '1. Open the repository settings, then Secrets.',
        '2. Add `STAGING_DB_PASSWORD` with the value from your password manager.',
        '3. Re-run the `deploy-staging` workflow.',
        '4. Expect: the job ends green and the staging realm answers.',
        '',
        '## Evidence',
        '',
        'none',
        '',
        '## Answer',
        '',
      ],
    },
    {
      project: 'wow-market',
      path: 'docs/asks/A008-snapshot-retention.md',
      md: [
        '---',
        'id: A008',
        'kind: decide',
        'status: open',
        'story: 064',
        'sprint: S09',
        'holds: nothing',
        'created: 2026-12-03',
        '---',
        '',
        '# How long are price snapshots kept?',
        '',
        '## Context',
        '',
        'Story 064 stores one price snapshot per item and hour. It was built with 90 days as the',
        'assumption; the table grows by about 40 MB a month.',
        '',
        '## Task',
        '',
        '1. 90 days (recommended): covers a full patch cycle; this is what is built.',
        '2. 30 days: a third of the storage, no comparison across seasons.',
        '3. Forever, rolled up to daily values after 90 days: one more job to maintain.',
        '',
        '## Evidence',
        '',
        'none',
        '',
        '## Answer',
        '',
      ],
    },
    {
      project: 'Hantsch-MMO',
      path: 'docs/asks/A029-minimap.md',
      md: [
        '---',
        'id: A029',
        'kind: look',
        'status: open',
        'story: 112',
        'sprint: S03',
        'holds: nothing',
        'created: 2026-12-04',
        '---',
        '',
        '# Does the new minimap read well?',
        '',
        '## Context',
        '',
        'Story 112 moved the minimap to the top right and added quest markers. Layout and',
        'legibility are judged by eye; there is no test for them.',
        '',
        '## Task',
        '',
        '1. Start the client with `npm run dev` and log in as the test character.',
        '2. Walk to the market square.',
        '3. You should see: the minimap top right, three yellow quest markers, your position as a white arrow.',
        '',
        '## Evidence',
        '',
        'docs/sprints/S03/evidence/112-minimap.png',
        '',
        '## Answer',
        '',
      ],
    },
    {
      project: 'wow-market',
      path: 'docs/asks/A009-release-check-no.md',
      uncommitted: true,
      md: [
        '---',
        'id: A009',
        'kind: do',
        'status: open',
        'story: none',
        'sprint: S09',
        'holds: nothing',
        'created: 2026-12-06',
        '---',
        '',
        '# releasable: NO, a migration test is red on the merge',
        '',
        '## Context',
        '',
        'The release check merged `dev` into `main` in a throwaway clone. `migrations.test.ts`',
        'fails there, because `main` carries a hotfix migration that `dev` has not seen. Nothing',
        'was merged or pushed.',
        '',
        '## Task',
        '',
        '1. On `dev`, run `git merge main`.',
        '2. Run `npm test -- migrations`.',
        '3. Run `/release-check` again.',
        '4. Expect: 14 tests pass, then `releasable: yes`.',
        '',
        '## Evidence',
        '',
        'docs/sprints/S09/release-check.log',
        '',
        '## Answer',
        '',
      ],
    },
    {
      project: 'claude',
      path: 'docs/asks/A014-merge-s14.md',
      md: [
        '---',
        'id: A014',
        'kind: do',
        'status: open',
        'story: none',
        'sprint: S14',
        'holds: nothing',
        'created: 2026-12-07',
        '---',
        '',
        '# Merge S14 into main and push',
        '',
        '## Context',
        '',
        'Sprint S14 is done: 6 of 6 stories, the regression gate is green and the release check',
        'says yes. Merge and push stay your click.',
        '',
        '## Task',
        '',
        '1. Run `git checkout main`, then `git merge --no-ff sprint/S14`.',
        '2. Run `git push`.',
        '3. Expect: the release workflow starts and tags `ai-scrum-v1.9.0`.',
        '',
        '## Evidence',
        '',
        'none',
        '',
        '## Answer',
        '',
      ],
    },
    {
      project: 'claude',
      path: 'docs/asks/A013-setup-summary.md',
      md: [
        '---',
        'id: A013',
        'kind: look',
        'status: answered',
        'story: 026',
        'sprint: S14',
        'holds: nothing',
        'created: 2026-12-06',
        '---',
        '',
        '# Is the new setup summary clear?',
        '',
        '## Context',
        '',
        'Story 026 rewrote what `/ai-scrum:setup` prints at the end. Wording is judged by you,',
        'not by a test.',
        '',
        '## Task',
        '',
        '1. In a scratch project, run `/ai-scrum:setup`.',
        '2. Read the last block it prints.',
        '3. You should see: what was installed, what was skipped and the next command, in under ten lines.',
        '',
        '## Evidence',
        '',
        'none',
        '',
        '## Answer',
        '',
        'Done.',
        '',
        'The skipped list is fine. Put the next command first, it is the line I look for.',
        '',
      ],
    },
  ]

  // ------------------------------------------------------------------ parsing

  // "1. text" items; a line that does not start an item continues the one before it.
  function numbered(text) {
    const items = []
    for (const line of text.split('\n')) {
      const start = /^\d+\.\s+(.*)$/.exec(line)
      if (start) items.push(start[1])
      else if (line.trim() && items.length) items[items.length - 1] += ` ${line.trim()}`
    }
    return items
  }

  function paragraph(text) {
    return text.split('\n').map(line => line.trim()).join(' ').trim()
  }

  function parseCard(file) {
    const text = file.md.join('\n')
    const front = /^---\n([\s\S]*?)\n---\n/.exec(text)
    const head = {}
    for (const line of front[1].split('\n')) {
      const at = line.indexOf(':')
      if (at > 0) head[line.slice(0, at).trim()] = line.slice(at + 1).trim()
    }
    const body = text.slice(front[0].length)
    const sections = {}
    for (const part of body.split(/^## /m).slice(1)) {
      const end = part.indexOf('\n')
      sections[(end < 0 ? part : part.slice(0, end)).trim()] = end < 0 ? '' : part.slice(end + 1).trim()
    }
    const items = numbered(sections.Task || '')

    // Guess: an option is "label: explanation", split at the first colon. The format only says
    // the first option is the recommendation; "(recommended)" is the example's habit.
    const options = head.kind !== 'decide' ? [] : items.map((item, index) => {
      const cut = item.indexOf(': ')
      return {
        n: index + 1,
        label: (cut < 0 ? item : item.slice(0, cut)).replace(/\s*\(recommended\)\s*$/i, ''),
        detail: cut < 0 ? '' : item.slice(cut + 2),
      }
    })

    // Guess: a step that starts with "Expect:" or "You should see:" is what to expect, not
    // something to tick. The format asks for "steps and what to expect" without a mark for it.
    let expect = null
    const steps = []
    if (head.kind !== 'decide') {
      for (const item of items) {
        const match = /^(Expect|You should see):\s*(.*)$/i.exec(item)
        if (match) expect = { label: match[1], text: match[2] }
        else steps.push({ n: steps.length + 1, text: item })
      }
    }

    const evidenceText = (sections.Evidence || 'none').trim()
    const evidence = evidenceText.toLowerCase() === 'none' ? [] : evidenceText.split('\n')
      .map(line => line.replace(/^[-*]\s+/, '').trim())
      .filter(Boolean)
      .map(path => ({ path, image: /\.(png|jpe?g|gif|webp)$/i.test(path) }))

    // An answer the app wrote reads back as it was given: "2. label" is option 2, "Done." is Done.
    const answerText = (sections.Answer || '').trim()
    const answerLines = answerText ? answerText.split('\n').filter(line => line.trim()) : []
    const first = answerLines[0] || ''
    const picked = head.kind === 'decide' ? options[Number((/^(\d+)\.\s/.exec(first) || [])[1]) - 1] : null

    return {
      // Card ids run per project, so the app needs project and id together.
      key: `${file.project}/${head.id}`,
      id: head.id,
      project: file.project,
      path: file.path,
      uncommitted: file.uncommitted === true,
      kind: head.kind,
      status: head.status,
      story: head.story === 'none' ? null : head.story,
      storyTitle: STORY_TITLES[`${file.project}/${head.story}`] || '',
      sprint: head.sprint === 'none' ? null : head.sprint,
      holds: head.holds === 'nothing' ? null : head.holds,
      created: head.created,
      title: (/^# (.+)$/m.exec(body) || ['', ''])[1],
      context: paragraph(sections.Context || ''),
      options,
      steps,
      expect,
      evidence,
      answer: head.status === 'answered'
        ? {
            summary: picked ? picked.label : first === 'Done.' ? 'Done' : first,
            note: answerLines.slice(1).join(' '),
            lines: answerLines,
            option: picked ? picked.n : null,
            when: 'this morning',
          }
        : null,
      // App-only state: none of it is written to the project.
      later: false,
      discussing: false,
      ticks: new Set(),
      draft: '',
      preview: false,
    }
  }

  // ------------------------------------------------------------------ store

  const cards = FILES.map(parseCard)
  const listeners = new Set()
  // `last` is what the status line shows; `undoable` is the answer or snooze Z takes back.
  let last = null
  let undoable = null
  let stamp = 0

  const byKey = key => cards.find(card => card.key === key) || null
  const days = card => Math.round((Date.parse(TODAY) - Date.parse(card.created)) / 86400000)
  const age = card => (days(card) <= 0 ? 'today' : `${days(card)}d`)

  // Cards that hold work first, then the longest waiting.
  const byUrgency = (a, b) =>
    (a.holds ? 0 : 1) - (b.holds ? 0 : 1) || a.created.localeCompare(b.created) || a.key.localeCompare(b.key)

  const open = () => cards.filter(card => card.status === 'open' && !card.later).sort(byUrgency)
  const later = () => cards.filter(card => card.status === 'open' && card.later).sort(byUrgency)
  const answered = () =>
    cards.filter(card => card.status === 'answered').sort((a, b) => (b.answer.at || 0) - (a.answer.at || 0))

  function emit(action) {
    if (action.type === 'answered' || action.type === 'later') undoable = action
    else if ((action.type === 'undone' || action.type === 'woken') && undoable && undoable.key === action.key) undoable = null
    if (action.type !== 'redraw') last = action
    for (const listener of [...listeners]) listener(action)
  }

  // how: { option: n } | { done: true } | { text: true }. A draft in the note field goes along
  // as a note, or is the whole answer for `text`.
  function answer(card, how) {
    const note = card.draft.trim()
    let summary = note
    const lines = []
    if (how.option) {
      const option = card.options[how.option - 1]
      summary = option.label
      lines.push(`${option.n}. ${option.label}`)
    } else if (how.done) {
      summary = 'Done'
      lines.push('Done.')
    }
    if (note) lines.push(note)
    stamp += 1
    card.answer = { summary, note: how.text ? '' : note, lines, option: how.option || null, when: 'just now', at: stamp }
    card.status = 'answered'
    card.later = false
    card.discussing = false
    card.draft = ''
    card.preview = false
    emit({ type: 'answered', key: card.key })
  }

  function undo(card) {
    card.status = 'open'
    card.answer = null
    emit({ type: 'undone', key: card.key })
  }

  function snooze(card) {
    card.later = true
    emit({ type: 'later', key: card.key })
  }

  function wake(card) {
    card.later = false
    emit({ type: 'woken', key: card.key })
  }

  function discuss(card) {
    card.discussing = true
    emit({ type: 'discuss', key: card.key })
  }

  function tick(card, n) {
    if (card.ticks.has(n)) card.ticks.delete(n)
    else card.ticks.add(n)
    emit({ type: 'redraw', key: card.key })
  }

  function say(text) {
    emit({ type: 'info', text })
  }

  // Takes back the last answer or the last "Later". Returns the card it touched.
  function undoLast() {
    const card = undoable ? byKey(undoable.key) : null
    if (!card) return null
    if (undoable.type === 'answered' && card.status === 'answered') undo(card)
    else if (undoable.type === 'later' && card.later) wake(card)
    else return null
    return card
  }

  // ------------------------------------------------------------------ rendering

  const esc = value =>
    String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

  // The only inline markdown the cards use is `code`. In a step it is a command to copy.
  function inline(text, copy = false) {
    return esc(text).replace(/`([^`]+)`/g, (_, code) =>
      copy ? `<code class="cmd" data-act="copy" title="Click to copy">${code}</code>` : `<code>${code}</code>`)
  }

  const kindChip = card => `<span class="ib-kind ${card.kind}">${card.kind.toUpperCase()}</span>`

  function taskHint(card) {
    if (card.kind === 'decide') return 'choose one'
    return card.kind === 'do' ? 'by hand' : 'by eye'
  }

  function optionHtml(card, option) {
    const recommended = option.n === 1
    const tag = recommended
      ? `<span class="tag">recommended${card.holds ? '' : ' <i>· work goes on with this</i>'}</span>`
      : ''
    const detail = option.detail ? `<span class="detail">${inline(option.detail)}</span>` : ''
    if (card.status === 'answered') {
      const chosen = card.answer.option === option.n
      return `<div class="opt ${chosen ? 'chosen' : 'passed'}">
        <span class="kbd">${chosen ? '✓' : option.n}</span>
        <span><span class="label">${inline(option.label)}</span>${tag}</span>${detail}
      </div>`
    }
    return `<button type="button" class="opt${recommended ? ' rec' : ''}" data-act="pick" data-n="${option.n}">
      <span class="kbd">${option.n}</span>
      <span><span class="label">${inline(option.label)}</span>${tag}</span>
      ${recommended ? '<span class="kbd enter" title="Enter takes the recommendation">⏎</span>' : ''}${detail}
    </button>`
  }

  function taskHtml(card) {
    if (card.kind === 'decide') {
      return `<div class="opts">${card.options.map(option => optionHtml(card, option)).join('')}</div>`
    }
    const steps = card.steps.map(step => {
      const on = card.ticks.has(step.n)
      return `<li class="step${on ? ' on' : ''}" data-act="tick" data-n="${step.n}" role="checkbox" aria-checked="${on}">
        <span class="kbd">${on ? '✓' : step.n}</span><span class="text">${inline(step.text, true)}</span>
      </li>`
    }).join('')
    const expect = card.expect
      ? `<div class="expect"><b>${esc(card.expect.label)}</b><span>${inline(card.expect.text)}</span></div>`
      : ''
    return `<ol class="steps">${steps}</ol>${expect}`
  }

  function evidenceHtml(card) {
    if (card.evidence.length === 0) return '<div class="ev"><span class="none">none</span></div>'
    return `<div class="ev">${card.evidence.map((item, index) => item.image
      ? `<button type="button" class="thumb" data-act="evidence" data-i="${index}" title="Open larger (E)">${screenshot()}</button>
         <span class="ev-meta"><span class="mono">${esc(item.path)}</span><span>Click or <span class="kbd">E</span> to open larger</span></span>`
      : `<span class="ev-file mono" data-act="file" data-i="${index}" title="Open the file">${esc(item.path)}</span>`).join('')}</div>`
  }

  // Unobtrusive on purpose: the app is read-only today, and this is the first thing it writes.
  function destHtml(card) {
    const toggle = `<button type="button" class="link" data-act="preview" title="The lines the app writes into the card file">${card.preview ? 'hide' : 'show'}</button>`
    const file = `<span class="mono">${esc(card.path)}</span> · <span class="mono">status: answered</span>`
    if (card.status === 'answered') {
      return `<div class="dest">Written to ${file} · the next workflow command closes it ${toggle}</div>${diffHtml(card)}`
    }
    if (card.draft.trim()) {
      const withNote = card.kind === 'decide' ? 'Esc, then a number, sends it as a note with that option.' : 'Done sends it as a note.'
      return `<div class="dest">Enter sends the text as your answer. ${withNote}</div>`
    }
    return `<div class="dest">Writes ${file} ${toggle}</div>${diffHtml(card)}`
  }

  function diffHtml(card) {
    if (!card.preview) return ''
    const lines = card.answer ? card.answer.lines : ['<your choice, Done, or your text>']
    return `<pre class="diff"><span class="del">- status: open</span>
<span class="add">+ status: answered</span>
  ## Answer
${lines.map(line => `<span class="add">+ ${esc(line)}</span>`).join('\n')}</pre>`
  }

  function answerHtml(card) {
    if (card.status === 'answered') {
      return `<div class="answered">
        <span class="ok">✓</span>
        <span class="what"><b>${esc(card.answer.summary)}</b>
          ${card.answer.note ? `<div class="note">${esc(card.answer.note)}</div>` : ''}
          <div class="note">answered ${esc(card.answer.when)}</div></span>
        <button type="button" data-act="undo" title="Set the card back to status: open and remove the answer">Undo <span class="kbd">Z</span></button>
      </div>${destHtml(card)}`
    }
    const done = card.kind === 'decide' ? '' :
      '<button type="button" class="btn-primary" data-act="done">Done <span class="kbd">⏎</span></button>'
    const snooze = card.later
      ? '<button type="button" data-act="wake" title="Back into the open list">Wake <span class="kbd">L</span></button>'
      : '<button type="button" data-act="later" title="Snoozed in the app only, until tomorrow. Nothing is written to the project.">Later <span class="kbd">L</span></button>'
    return `<div class="ans">
        ${done}${snooze}
        <button type="button" data-act="discuss" title="Bring the project's VS Code window forward and hand this card to its Claude Code session">Discuss <span class="kbd">D</span></button>
        <input type="text" data-note placeholder="Note, or your own answer" aria-label="Note, or your own answer" value="${esc(card.draft)}">
        <button type="button" data-act="send"${card.draft.trim() ? '' : ' disabled'}>Send</button>
      </div>${destHtml(card)}`
  }

  // variant: 'pane' (label column, the app's density) or 'round' (stacked and larger).
  function cardHtml(card, variant = 'pane') {
    const story = card.story
      ? `<span class="sep">·</span><span class="story">story ${esc(card.story)}${card.storyTitle ? ` ${esc(card.storyTitle)}` : ''}</span>`
      : ''
    const sprint = card.sprint ? `<span class="sep">·</span><span>${esc(card.sprint)}</span>` : ''
    const image = card.evidence.some(item => item.image)
    return `<article class="card ${variant} ${card.kind}${card.status === 'answered' ? ' done' : ''}" data-card="${esc(card.key)}">
      <header class="card-head">
        ${kindChip(card)}
        <span class="proj">${esc(card.project)}</span>${story}${sprint}
        <span class="sep">·</span><span title="created ${esc(card.created)}">${age(card)}</span>
        ${card.uncommitted ? '<span class="pv-badge" title="This card is not committed yet. It rides in the next commit, and so does your answer.">uncommitted</span>' : ''}
        ${card.later ? '<span class="pv-badge" title="Snoozed in the app only">later</span>' : ''}
        ${card.discussing ? '<span class="talk">in discussion</span>' : ''}
        <span class="spacer"></span>
        <span class="id mono">${esc(card.id)}</span>
      </header>
      ${card.holds ? `<div class="card-holds"><b>⚠ Holds work</b><span>${esc(card.holds)} until you answer</span></div>` : ''}
      <h2 class="card-title">${inline(card.title)}</h2>
      <div class="card-rows">
        <div class="sec"><div class="lbl">Context</div><div class="val ctx">${inline(card.context)}</div></div>
        <div class="pair${image ? ' image' : ''}">
          <div class="sec"><div class="lbl">Task <small>${taskHint(card)}</small></div><div class="val">${taskHtml(card)}</div></div>
          <div class="sec${card.evidence.length ? '' : ' none'}"><div class="lbl">Evidence</div><div class="val">${evidenceHtml(card)}</div></div>
        </div>
        <div class="sec"><div class="lbl">Answer</div><div class="val">${answerHtml(card)}</div></div>
      </div>
    </article>`
  }

  // The main window's tab bar with the new first tab. The open count is on the tab itself; the
  // cards that hold work stand next to it, in amber, whichever tab is shown: without the tray
  // this is where the owner sees that something waits on him.
  const TABS = [['inbox', 'Inbox'], ['projects', 'Projects'], ['sessions', 'Sessions (3)'], ['history', 'History'], ['settings', 'Settings']]

  function tabsHtml(active, extra = '') {
    const count = open().length
    const holding = open().filter(card => card.holds).length
    return TABS.map(([id, label]) => {
      const state = active === id ? 'active' : ''
      if (id !== 'inbox') return `<button type="button" class="${state}" data-tab="${id}">${label}</button>`
      return `<button type="button" class="${state}" data-tab="inbox" title="${count} open card${count === 1 ? '' : 's'}">Inbox<span class="ib-count${count ? '' : ' zero'}">${count}</span></button>
        ${holding ? `<button type="button" class="ib-holdcount" data-holds-jump title="Go to the cards that hold work">⚠ ${holding} hold${holding === 1 ? 's' : ''} work</button>` : ''}`
    }).join('') + `<span class="spacer"></span>${extra}<span class="meta">212 in history</span>
      <button type="button" data-refresh>Refresh</button>`
  }

  function otherTabHtml(id) {
    const name = TABS.find(tab => tab[0] === id)[1].split(' (')[0]
    return `<div class="empty" style="flex:1">The ${name} tab is as it is today and not part of this prototype.<br>The inbox counts stay in the tab bar.</div>`
  }

  // One line saying what just happened, with the way back.
  function lastHtml() {
    const card = last && last.key ? byKey(last.key) : null
    const name = card ? `<b>${esc(card.project)} ${esc(card.id)}</b>` : ''
    const undoButton = card && undoable && undoable.key === card.key
      ? `<button type="button" data-card="${esc(card.key)}" data-act="${last.type === 'later' ? 'wake' : 'undo'}">Undo <span class="kbd">Z</span></button>`
      : ''
    if (!last) return ''
    if (last.type === 'answered') {
      return `<span class="ok">✓</span><span class="txt">${name} answered: ${esc(card.answer.summary)}
        <span class="mono">→ ${esc(card.path)}</span></span><span class="spacer"></span>${undoButton}`
    }
    if (last.type === 'later') {
      return `<span class="txt">${name} snoozed until tomorrow, in the app only.</span><span class="spacer"></span>${undoButton}`
    }
    if (last.type === 'undone') return `<span class="txt">${name} is open again: <span class="mono">status: open</span>, the answer removed.</span>`
    if (last.type === 'woken') return `<span class="txt">${name} is back in the open list.</span>`
    if (last.type === 'discuss') {
      return `<span class="txt">Discuss ${name}: would bring the ${esc(card.project)} window forward and hand the card to its Claude Code session. Stub, the card stays open.</span>`
    }
    return `<span class="txt">${esc(last.text)}</span>`
  }

  // A stand-in for the screenshot a `look` card links: a game view with the minimap top right,
  // three yellow markers and a white arrow, as the sample card's step 3 describes it.
  let shots = 0
  function screenshot() {
    shots += 1
    const sky = `sc-sky-${shots}`
    const stall = (x, y, w, colour) => `<rect x="${x}" y="${y}" width="${w}" height="34" fill="#8a6a45"/>
      <path d="M${x - 8} ${y} h${w + 16} l-10 -18 h${-(w - 4)} z" fill="${colour}"/>`
    const slots = [0, 1, 2, 3, 4, 5]
      .map(i => `<rect x="${212 + i * 37}" y="316" width="31" height="31" rx="5" fill="#141821" stroke="#6f7890" stroke-width="1.5"/>`)
      .join('')
    const marker = (x, y) => `<circle cx="${x}" cy="${y}" r="6" fill="#ffd60a" stroke="#3a2f00" stroke-width="1.5"/>`
    return `<svg viewBox="0 0 640 360" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Placeholder screenshot: a game view with the minimap top right">
      <defs><linearGradient id="${sky}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6aa9de"/><stop offset="1" stop-color="#d3e8f4"/></linearGradient></defs>
      <rect width="640" height="360" fill="url(#${sky})"/>
      <path d="M0 196 Q110 140 230 188 T450 176 T640 196 V360 H0Z" fill="#86b472"/>
      <path d="M0 232 Q170 196 330 226 T640 220 V360 H0Z" fill="#6c9f5a"/>
      <path d="M70 360 L232 244 H420 L582 360Z" fill="#cdbb93"/>
      <path d="M150 303 H500 M196 270 H456" stroke="#b9a67d" stroke-width="2"/>
      ${stall(120, 236, 70, '#c0564b')}${stall(446, 232, 78, '#4f79b8')}${stall(274, 206, 86, '#d9a441')}
      <circle cx="318" cy="276" r="9" fill="#2f3348"/><rect x="308" y="285" width="20" height="32" rx="7" fill="#4b62b5"/>
      <rect x="14" y="14" width="158" height="42" rx="7" fill="#0b0e14" opacity="0.6"/>
      <rect x="24" y="24" width="138" height="8" rx="4" fill="#3ec46a"/><rect x="24" y="38" width="92" height="8" rx="4" fill="#4d8df0"/>
      <rect x="204" y="308" width="232" height="47" rx="8" fill="#0b0e14" opacity="0.6"/>${slots}
      <g transform="translate(556 84)">
        <circle r="62" fill="#182030" stroke="#efe8d2" stroke-width="4"/>
        <path d="M-46 14 H46 M-4 -50 V50 M-40 -22 L30 34" stroke="#56647f" stroke-width="6" stroke-linecap="round" fill="none"/>
        <rect x="-24" y="-6" width="40" height="30" rx="3" fill="#33405a"/>
        ${marker(-30, -24)}${marker(26, -30)}${marker(32, 28)}
        <path d="M-4 -6 L4 14 L-4 9 L-12 14Z" fill="#fff" stroke="#182030" stroke-width="1"/>
      </g>
      <text x="16" y="346" font-family="Segoe UI, sans-serif" font-size="11" fill="#fff" opacity="0.85">placeholder screenshot</text>
    </svg>`
  }

  // ------------------------------------------------------------------ evidence, opened larger

  function openEvidence(card, index) {
    const item = card.evidence[index] && card.evidence[index].image
      ? card.evidence[index]
      : card.evidence.find(entry => entry.image)
    if (!item) return false
    closeOverlay()
    const box = document.createElement('div')
    box.className = 'lightbox'
    box.innerHTML = `<figure>${screenshot()}<figcaption><span class="mono">${esc(card.project)}/${esc(item.path)}</span>
      <span class="spacer"></span><span><span class="kbd">Esc</span> closes</span></figcaption></figure>`
    box.addEventListener('click', closeOverlay)
    document.querySelector('.win').appendChild(box)
    return true
  }

  const overlayOpen = () => document.querySelector('.lightbox') !== null

  function closeOverlay() {
    const box = document.querySelector('.lightbox')
    if (box) box.remove()
    return box !== null
  }

  // ------------------------------------------------------------------ input

  const typing = target => target instanceof HTMLElement && target.matches('input, textarea, select')

  function copy(text) {
    const done = () => say(`Copied: ${text}`)
    const failed = () => say(`Would copy: ${text} (the clipboard is not available here)`)
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, failed)
    else failed()
  }

  function act(card, name, element) {
    const n = Number(element && element.dataset.n)
    const index = Number((element && element.dataset.i) || 0)
    if (name === 'pick') answer(card, { option: n })
    else if (name === 'done') answer(card, { done: true })
    else if (name === 'send' && card.draft.trim()) answer(card, { text: true })
    else if (name === 'later') snooze(card)
    else if (name === 'wake') wake(card)
    else if (name === 'discuss') discuss(card)
    else if (name === 'undo') undo(card)
    else if (name === 'tick' && card.status === 'open') tick(card, n)
    else if (name === 'evidence') openEvidence(card, index)
    else if (name === 'file') say(`Would open ${card.project}/${card.evidence[index].path} in the editor.`)
    else if (name === 'copy') copy(element.textContent)
    else if (name === 'preview') {
      card.preview = !card.preview
      emit({ type: 'redraw', key: card.key })
    }
  }

  // Clicks on anything marked data-act inside (or on) an element marked data-card, and the note
  // field. One listener per page.
  function wire(root) {
    const cardOf = element => {
      const host = element.closest('[data-card]')
      return host ? byKey(host.dataset.card) : null
    }
    root.addEventListener('click', event => {
      const element = event.target.closest('[data-act]')
      const card = element && !element.disabled ? cardOf(element) : null
      if (card) act(card, element.dataset.act, element)
    })
    root.addEventListener('input', event => {
      if (!event.target.matches('[data-note]')) return
      const card = cardOf(event.target)
      card.draft = event.target.value
      // Not a re-render: that would take the focus out of the field.
      const host = event.target.closest('[data-card]')
      host.querySelector('[data-act="send"]').disabled = !card.draft.trim()
      const dest = host.querySelector('.dest')
      const diff = host.querySelector('.diff')
      if (diff) diff.remove()
      dest.outerHTML = destHtml(card)
    })
    root.addEventListener('keydown', event => {
      if (!event.target.matches('[data-note]')) return
      const card = cardOf(event.target)
      if (event.key === 'Enter') {
        event.preventDefault()
        act(card, 'send', null)
      } else if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        event.target.blur()
      }
    })
  }

  // The keys both variants share, for the card in view. Returns true when the key was used.
  function cardKey(event, card) {
    if (event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return false
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
    if (!card) return key === 'z' && undoLast() !== null
    if (key === 'z') {
      if (card.status === 'answered') undo(card)
      else if (!undoLast()) return false
      return true
    }
    if (card.status !== 'open') return false
    if (/^[1-9]$/.test(key)) {
      const n = Number(key)
      if (card.kind === 'decide' && n <= card.options.length) answer(card, { option: n })
      else if (card.kind !== 'decide' && n <= card.steps.length) tick(card, n)
      else return false
      return true
    }
    if (key === 'Enter') {
      // A focused button or link keeps its own Enter.
      if (event.target instanceof HTMLElement && event.target.closest('button, a')) return false
      answer(card, card.kind === 'decide' ? { option: 1 } : { done: true })
      return true
    }
    if (key === 'l') {
      if (card.later) wake(card)
      else snooze(card)
      return true
    }
    if (key === 'd') {
      discuss(card)
      return true
    }
    if (key === 'e') return openEvidence(card, 0)
    if (key === 'n') {
      const field = document.querySelector('[data-note]')
      if (field) field.focus()
      return field !== null
    }
    return false
  }

  // ------------------------------------------------------------------ prototype chrome

  const PAGES = [
    ['index.html', 'Overview'],
    ['v1-inbox.html', '1 · List and card'],
    ['v2-round.html', '2 · Round of questions'],
  ]

  function setTheme(theme) {
    if (theme === 'dark' || theme === 'light') document.documentElement.dataset.theme = theme
    else delete document.documentElement.dataset.theme
    try {
      localStorage.setItem('sc-proto-theme', theme)
    } catch {
      /* storage unavailable: the choice simply does not survive the page */
    }
  }

  function storedTheme() {
    const asked = new URLSearchParams(location.search).get('theme')
    if (asked) return asked
    try {
      return localStorage.getItem('sc-proto-theme') || 'auto'
    } catch {
      return 'auto'
    }
  }

  function nav(current) {
    const element = document.querySelector('.proto-nav')
    const draw = () => {
      const theme = storedTheme()
      element.innerHTML = `<span class="name">Scrum Control inbox · prototype</span>
        ${PAGES.map(([href, label]) => `<a href="${href}" class="${href === current ? 'on' : ''}">${label}</a>`).join('')}
        <span class="spacer"></span><span>Theme</span>
        ${['auto', 'dark', 'light'].map(name => `<button type="button" data-theme-pick="${name}" class="${name === theme ? 'on' : ''}">${name[0].toUpperCase()}${name.slice(1)}</button>`).join('')}
        <button type="button" data-reset title="Reload the page: every answer is in memory only">Reset sample data</button>`
    }
    element.addEventListener('click', event => {
      const pick = event.target.closest('[data-theme-pick]')
      if (pick) {
        // A theme given in the address would win over the click on the next draw.
        try {
          history.replaceState(null, '', location.pathname + location.hash)
        } catch {
          /* a file: page may refuse it; the stored choice still applies after a reload */
        }
        setTheme(pick.dataset.themePick)
        draw()
      } else if (event.target.closest('[data-reset]')) location.reload()
    })
    draw()
  }

  setTheme(storedTheme())

  return {
    cards, byKey, open, later, answered, age, say,
    on: listener => listeners.add(listener),
    esc, inline, kindChip, cardHtml, lastHtml, tabsHtml, otherTabHtml,
    wire, cardKey, typing, overlayOpen, closeOverlay, nav,
  }
})()

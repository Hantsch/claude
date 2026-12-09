# CLAUDE.md

Guidance for Claude Code when working **in this repository**. For how to *use* the published
plugins, see [README.md](README.md) and each plugin's own README.

## What this repository is

A public plugin marketplace for Claude Code. The marketplace content has no build step: the
product is markdown (commands, agents, templates) plus two JSON manifests, and the PowerShell
scripts in [scripts/](scripts/) only validate and release that content. The one exception to
"no application" lives apart in [apps/scrum-control/](apps/scrum-control/): **Scrum Control**, a
standalone desktop app for Windows and macOS (Electron; NSIS installer, dmg) with its own `CLAUDE.md`, its own test lanes
and its own releases (`scrum-control-v*` tags). Nothing under `plugins/` depends on it, and the
plugin tooling ignores it.

```
.claude-plugin/marketplace.json   marketplace manifest — lists every plugin
plugins/<name>/
  .claude-plugin/plugin.json      plugin manifest (name, description, version)
  commands/*.md                   slash commands, invoked as /<name>:<command>
  agents/*.md                     subagent definitions
  skills/<name>/SKILL.md          skills, matched against a task by their description
  output-styles/*.md              output styles, offered in the user's /config picker
  hooks/hooks.json                a mod: names its hooks module under "modules"
  hooks/*.tsx  types/index.d.ts   the module (TypeScript, no build step) and its state contract
  tests/*.test.tsx                the mod's tests, run by `claude plugin test`
  templates/*                     files the plugin writes into a consuming project
  templates/workflow/             managed payload: the project's OWN commands/agents
    commands/*.md  agents/*.md
  templates/skills/<group>/       managed payload: the project's OWN skills, per stack group
    <skill>/SKILL.md
  README.md                       at a glance, for the user: what, when, how
  REFERENCE.md                    the details behind the README (optional)
  CHANGELOG.md
apps/scrum-control/               the Scrum Control desktop app: its own CLAUDE.md, package.json,
                                  scripts/*.ps1 (release lane) and CHANGELOG.md; imports
                                  plugins/scrum-cockpit/hooks/scan.ts
scripts/*.ps1                     validate, plan-release, release, ci-release (the plugins)
.github/workflows/                validate (push + PR), release (push to main) - the plugins;
                                  scrum-control-validate, scrum-control-release - the app
CONTRIBUTING.md                   layout, adding a plugin, testing, releasing (for maintainers)
docs/troubleshooting.md           the full diagnosis behind the README's short fixes
inbox/                            staging area for drafts, not shipped by any plugin
```

Four plugins, in three shapes:

- **Installers:** [ai-scrum](plugins/ai-scrum/) — a spec-driven Scrum workflow whose state *and
  whose commands* live in the consuming repository — and [tech-rules](plugins/tech-rules/), which
  installs the house rules for a project's stack as that project's own skills. Both register
  exactly one command, `setup`, and ship everything else as payload.
- **Direct-ship:** [common](plugins/common/) — output styles plus `premortem`, `secrets-scan` and `architecture-review`.
  Its content stays in the plugin, so `/plugin update` is the whole update story. That fits
  because these are tools for the person at the keyboard, not rules a repository has to enforce.
- **Mod:** [scrum-cockpit](plugins/scrum-cockpit/) — a hooks module that changes Claude Code's own
  interface: a band above the prompt and a pane beside the chat showing a project's ai-scrum state
  and the running subagents. Direct-ship for the same reason as `common`. It only *reads* what
  ai-scrum writes (profile, roadmap, sprint and story files, the `progress.md` trail lines, the lock
  files, the cards in `asks-path`, and `.git/ai-scrum/trail.md` + `release-checks.jsonl` from
  `/sprint` phase 4 and `/release-check`), so a change to those formats in ai-scrum is a change to
  `hooks/scan.ts` too. Mods run in
  the terminal, the desktop app's local sessions and the VS Code extension.

**The app is a different kind of thing.** [apps/scrum-control/](apps/scrum-control/) is not a
plugin and is not listed in `marketplace.json`; it is built, tested and released on its own. Read
its `CLAUDE.md` before touching it. What couples it to the rest of this repository:

- **It imports `plugins/scrum-cockpit/hooks/scan.ts`** (and the state contract in
  `plugins/scrum-cockpit/types/index.d.ts`) to read a project's ai-scrum state, and for the one
  thing it writes into a project: the answer of a card, whose text transform (`withCardAnswer`)
  lives in `scan.ts` so that the card format is known in one place. `scan.ts` also holds what
  only the app shows - a story's parts (`parseStoryDetail`), the design prototypes
  (`scanPrototypes`) and what a project's ai-scrum files weigh and which of them a cleanup may
  take (`scanFootprint`). So a change to
  the ai-scrum file formats is a change to `scan.ts`, and `scan.ts` now serves **two consumers**:
  the scrum-cockpit mod and the app. Check both when you edit it, and give both a changelog note
  (`plugins/scrum-cockpit/CHANGELOG.md` and `apps/scrum-control/CHANGELOG.md`) when it changes what
  users see.
- **Its releases are separate**: tags `scrum-control-v<semver>`, a GitHub release (marked latest)
  with the installer, its `.blockmap`, `latest.yml`, the macOS dmg and zip files with
  `latest-mac.yml`, and `SHA256SUMS.txt`, cut by `.github/workflows/scrum-control-release.yml` through
  `apps/scrum-control/scripts/` - a Windows job creates the release as a draft, a macOS job adds
  its files and publishes it - on pushes that touch `apps/scrum-control/`,
  `plugins/scrum-cockpit/hooks/scan.ts` or `plugins/scrum-cockpit/types/index.d.ts`. The first
  release needs no tag: it ships `package.json`'s version on the first such push. The app's
  self-update (`electron-updater`) reads the repository's **latest** GitHub release, which is why
  the plugin releases create tags but **never a GitHub release**: one would become "latest" and
  every installed app's update check would fail on its missing `latest.yml` (`latest-mac.yml` on a Mac). Otherwise the two lanes
  never concern each other: the root `scripts/` look only at `plugins/<name>/` paths and
  `<name>-v*` tags.
- **One release at a time**: both release workflows share the concurrency group
  `release-${{ github.ref }}`, so the app and the plugins never push to `main` at once. Keep that
  group name identical in both if you ever touch either file.
- **Its notes follow the same rule**: `apps/scrum-control/CHANGELOG.md` needs `## Unreleased`
  bullets before a releasable commit, and the pre-push hook checks both lanes.

**Why the stack rules are payload and not plugin skills.** A plugin is installed per user, so a
contributor who never installed it gets none of the rules and nothing says so. Project skills in
`.claude/skills/` are discovered for everyone who clones, with no install and no trust dialog, and
declaring the plugin in the project's `.claude/settings.json` does not close the gap — a plugin
from an external source that only the project enables is not installed automatically. Hence the
retired `dotnet`, `react` and `electron` plugins: their rules are now tech-rules' payload. The
consequence for editing is unchanged, though — there is exactly **one** copy of a rule, the one in
`templates/skills/`. A project deviates by recording the deviation in its own `CLAUDE.md`, never by
editing its installed copy, and a rule must never be shipped in both shapes at once: a plugin skill
and a project skill of the same name both load, which doubles the context cost and the drift.

`tech-rules` additionally ships four **one-time files** (`templates/oneshot/launch.js`,
`templates/oneshot/json-store.ts`, `templates/oneshot/vitest-waits.ts`,
`templates/oneshot/setup-node-electron.yml`): code copied into a project once and user-owned forever. They
carry no managed marker and no lock entry — that is what separates them from the managed payload
directories.

**An installer is not a command set.** ai-scrum registers exactly one command,
`/ai-scrum:setup`. The workflow lives in `templates/workflow/{commands,agents}/` and is copied
into the consuming project as `.claude/commands/*.md` and `.claude/agents/*.md`, where it is
invoked without a namespace (`/refine 042`). Consequences when editing it: the files must be
self-contained (no `${CLAUDE_PLUGIN_ROOT}` — it does not resolve outside a plugin), they refer
to each other by project path (`.claude/commands/build.md`), and only `/ai-scrum:setup` keeps
its namespace. Setup owns them in the project: each carries an
`<!-- ai-scrum:managed <ai-scrum-version> -->` marker and a hash in `.claude/ai-scrum.lock`, so
an update replaces an untouched copy silently and asks about an edited one.

`tech-rules` works the same way, one level deeper: the payload is grouped by stack
(`templates/skills/<group>/<skill>/SKILL.md`), setup installs only the groups it detects — skill
descriptions sit in every session's context and get truncated when the listing overflows — and the
project copies live in `.claude/skills/<name>/` with `.claude/tech-rules.lock`. It also maintains a
block in the project's `CLAUDE.md` between `<!-- tech-rules:managed:start -->` and
`<!-- tech-rules:managed:end -->`, but only after an explicit yes and never a byte outside those
markers. Adding a rule to a group is dropping a folder into the payload: `setup.md` reads the
groups from disk, so it needs no edit.

## The one command to run

```
pwsh -File scripts/validate.ps1
```

Run it after **every** change to a manifest, command, agent or template — it is exactly what CI
runs, and it fails the release workflow too. It checks manifest validity and cross-manifest
version equality, semver, presence of README/CHANGELOG plus a `## Unreleased` section,
frontmatter on every command and agent, and that every referenced file actually ships.

The second command, and the one that keeps releases green:

```
pwsh -File scripts/check-notes.ps1
```

It asks the question the release workflow asks after the merge — *does every plugin whose
commits trigger a release actually have notes under `## Unreleased`?* — and answers it before
the push. It changes nothing. The **pre-push hook runs it for you** once you have enabled the
hooks in your clone:

```
git config core.hooksPath .githooks
```

That is a one-time, per-clone setting — git does not enable repository hooks by itself. Bypass
a single push with `git push --no-verify`.

## Authoring rules the validator enforces

- **Command frontmatter** needs `description`; `model` (if set) must be one of `opus`, `sonnet`,
  `haiku`, `fable`, `inherit`; `effort` (if set) one of `low`, `medium`, `high`, `xhigh`, `max`.
  `argument-hint` is free-form.
- **Agent frontmatter** needs `name` *and* `description`, and `name` must equal the file's base
  name (`agents/foo.md` → `name: foo`).
- **Output-style frontmatter** needs `description` (it is the line in the `/config` picker).
  `name` is optional and, unlike agents, *may* differ from the file name — it is the label users
  select and the value of the `outputStyle` setting. `keep-coding-instructions` and
  `force-for-plugin` must be `true`/`false` if present; a misspelled flag is silently ignored by
  Claude Code, so the validator is strict about them.
- **Skill frontmatter** needs `description` — it is the only thing Claude matches a task
  against, so write it as trigger conditions, not as a title. A skill is a *folder*:
  `skills/<name>/SKILL.md`; a loose `skills/foo.md` is never discovered and is a validation
  error, as is a skill folder without `SKILL.md`. `name` is optional but must equal the folder
  name if present. `user-invocable` and `disable-model-invocation` must be `true`/`false` —
  same reason as the output-style flags: a misspelling is silently ignored.
- **A plugin needs at least one of** `commands/`, `agents/`, `skills/`, `output-styles/`, or a
  hooks module named in `hooks/hooks.json`.
- **A mod's module must load.** Every path under `modules` in `hooks/hooks.json` must exist and be
  `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.mts` or `.cts`, and a `types` file named in
  `plugin.json` must exist — the validator checks those. What it cannot check is the module itself;
  run `claude plugin validate plugins/<name>` and `claude plugin test plugins/<name>` locally (CI has
  no `claude` CLI). The engine's own rules are strict and silent at run time: a function that is
  handed `$` must be declared at the top of a file, not inside `register`, and a JSX file must not
  name anything `h`, the factory JSX compiles against. `.claude-plugin/types/` is written by the
  engine whenever it loads the folder and ignored by its own `.gitignore`; never commit it.
- **The managed payload is validated like the real thing.** `templates/workflow/commands/*.md`
  and `.../agents/*.md` go through the same frontmatter checks (including agent `name` = file
  name), and `templates/skills/<group>/<skill>/SKILL.md` through the same skill checks (folder
  name = `name` if present, `description` present, boolean flags strict). A loose `*.md` in
  `templates/skills/` or directly in a group folder is an error, same as in a real `skills/`.
  *Every* file under either directory must carry the `<plugin>:managed <<plugin>-version>` marker
  the installer substitutes into — as `<!-- ... -->` or, for shell and YAML payload, as `# ...` —
  and must not contain `${CLAUDE_PLUGIN_ROOT}`. In a `SKILL.md` the marker goes after the closing
  `---` of the frontmatter, never before it. The directory is what separates the two template
  classes: `templates/workflow/` and `templates/skills/` are managed payload, anything else under
  `templates/` is a one-time scaffold that becomes user-owned on copy and therefore carries no
  marker.
- **Every file a plugin references must ship.** Two patterns are scanned in all `*.md` outside
  `templates/` — `SKILL.md` included: `${CLAUDE_PLUGIN_ROOT}/<path>` and a bare
  `templates/<path>.<ext>` in prose, subdirectories included. So mentioning
  `templates/whatever.md` in a README is a build failure unless that file exists.
- **Never use absolute paths** to plugin-shipped files. `${CLAUDE_PLUGIN_ROOT}` resolves to the
  installed plugin directory on the user's machine.
- **JSON manifests must be UTF-8 without BOM.** A BOM is a hard validation error, not something
  the tooling strips.

## Versions and releases — do not do this by hand

(This section is about the plugins. The app releases the same way in spirit - notes under
`## Unreleased`, a Conventional-Commit subject - but from `apps/scrum-control/`; see above and
that app's `CLAUDE.md`.)

Releases are automatic on merge to `main`. The version fields in `plugin.json` and
`marketplace.json` are **owned by the release workflow**; bumping them in a normal commit
creates a conflict with the bot's commit and, since the two must match, likely a red build.

While working, your only job is the notes:

1. Add every user-visible change to the plugin's `CHANGELOG.md` under `## Unreleased`, as
   `- ...` bullets. That section must never be deleted — the workflow renames it into the new
   version section and leaves a fresh empty one behind.
2. Use a Conventional-Commit subject, because that is what picks the bump level:
   `feat!:`/`BREAKING CHANGE` → major, `feat:` → minor, `fix:`/`perf:`/`refactor:`/plain →
   patch, `chore:`/`docs:`/`ci:`/`test:`/`style:`/`build:` → no release. `[skip release]`
   anywhere suppresses it.
3. Only commits touching `plugins/<name>/` count for that plugin. Changes to `scripts/`,
   `.github/` or the root README never release anything — but they still need a sensible commit
   type.

**The rule that fails builds:** a release with an empty or placeholder `## Unreleased` section is
refused rather than shipped. Either write the notes or classify the commit as
`chore:`/`docs:`/`[skip release]`.

Escape hatches, all safe to run locally:

```
pwsh -File scripts/plan-release.ps1 -Plugin ai-scrum        # what would release, and why
pwsh -File scripts/check-notes.ps1 -Plugin ai-scrum         # ... and would it be blocked?
pwsh -File scripts/ci-release.ps1 -DryRun                   # full run, no commit/tag/push
pwsh -File scripts/release.ps1 -Plugin ai-scrum -Bump minor # manual bump, no CI
```

`plan-release.ps1` and `check-notes.ps1` change nothing. `ci-release.ps1 -DryRun` *does* modify
files (revert with `git checkout -- .`).

## PowerShell constraints in scripts/

These are load-bearing, not style preferences:

- **Target PowerShell 5.1** (`#requires -Version 5.1`) even though CI uses `pwsh`. No `??`, no
  ternary, no `-AsHashtable`.
- **Keep `.ps1` files pure ASCII.** 5.1 reads a BOM-less script as ANSI, so an em dash's `0x94`
  byte is parsed as a quote and breaks the file. Emit such characters via `[char]0x2014`.
- **Write files with `[IO.File]::WriteAllText` and `UTF8Encoding($false)`**, never
  `Set-Content -Encoding UTF8` — 5.1 adds a BOM there, which then fails validation.
- Regexes over changelogs must consume `\r` explicitly (`[ \t\r]*$`), because these files are
  CRLF and .NET's `$` matches before `\n` only.

## Testing a change before pushing

```
/plugin marketplace add C:/development/Hantsch/claude
/plugin install <name>@hantsch
```

A local path source reads straight from the working tree, so command edits take effect without a
commit. Switch back with `/plugin marketplace remove hantsch` and re-adding `Hantsch/claude`.

A mod is quicker to try from its folder, in a terminal session, with hot reload on every save:

```
claude --plugin-dir plugins/scrum-cockpit
```

## Conventions

- **English everywhere** — docs, commands, templates, commit messages, changelogs. Consuming
  projects may generate artifacts in another language (ai-scrum's `doc-language`), and an output
  style may *instruct* Claude to answer in one (common's `Briefing`), but nothing in this
  repository is written in one.
- **Docs are written for the person using the plugin.** A README answers at a glance *what it is,
  when to use what, how to start* — a "you want … → use …" table, a diagram (mermaid) or an ASCII
  mock-up of the UI, install in three lines. The reasons, every option and every data source go to
  the plugin's `REFERENCE.md`. When a change adds or renames a command, skill, row or button,
  update both: the README's table and the reference.
- Semver per plugin: major = users must change something after updating, minor = new capability,
  patch = wording/fix.
- A plugin **never writes to a project's `.claude/settings.json`** — it proposes, the user
  decides. That is not pedantry: hooks execute code. `CLAUDE.md` is the user's file too, with one
  narrow exception — a block between explicit `<plugin>:managed:start` / `:managed:end` markers,
  written only after the user said yes, with every line outside the markers left byte for byte.
  Maintaining that block is worth the exception because it is the pointer that gets the right skill
  read at the right time, and hand-maintaining it in every repository is exactly the drift the
  payload model exists to remove.
- **Say what is enforced.** A skill is model-invoked and `CLAUDE.md` is advisory; neither gates
  anything. Real enforcement is a lint rule, a test or a hook. A command that installs rules says
  so plainly instead of implying the rules are binding.
- Every file a plugin writes into a project is either clearly plugin-owned (regenerated on
  update) or clearly user-owned (never overwritten). There is no third category.
- Project-specific facts belong in the plugin's own profile file in the consuming repo, never
  hardcoded into a command — that portability is the whole design.

## Adding a plugin

1. `plugins/<name>/.claude-plugin/plugin.json` with `name`, `description`, `version` (start at
   `1.0.0`), plus `README.md` and a `CHANGELOG.md` containing `## Unreleased` and a section for
   the current version.
2. Commands, agents, skills and/or output styles as markdown with the frontmatter above (at
   least one of the four must exist).
3. An entry in `.claude-plugin/marketplace.json` with `name`, `source: "./plugins/<name>"`,
   `description` and a `version` identical to `plugin.json`.
4. A row in the README's plugin table — no version number there. The release workflow rewrites
   only the manifests and the changelog, so any version repeated in the root README goes stale.
5. `pwsh -File scripts/validate.ps1`.

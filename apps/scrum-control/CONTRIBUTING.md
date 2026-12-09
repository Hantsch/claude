# Contributing

Scrum Control is a fork of claude-control 1.1.1 that adds the ai-scrum view and a window to control projects from. All commands below
run from `apps/scrum-control` inside the repository.

## Documents

- [docs/CONCEPT.md](docs/CONCEPT.md) — the spec for Scrum Control; start here
- [docs/CLAUDE-CONTROL-CONCEPT.md](docs/CLAUDE-CONTROL-CONCEPT.md) — the session monitor design it
  inherits
- [docs/RESEARCH.md](docs/RESEARCH.md) — the measured facts about Claude Code's on-disk data
- [docs/IMPLEMENTATION.md](docs/IMPLEMENTATION.md) — where each concept section lives in the code
  and the decisions taken where the concept left a choice open
- [CHANGELOG.md](CHANGELOG.md) — what changed per release
- [CLAUDE.md](CLAUDE.md) — the project rules, including the test lanes

## Development

Node 22+ required; `.node-version` pins the version CI uses.

```powershell
cd apps/scrum-control
npm ci

npm run cli            # print the live session list and exit
npm run cli -- --watch # keep printing status changes
npm run dev            # run the app with hot reload
npm run package        # build release\ScrumControl-Setup-<version>.exe (+ .blockmap, latest.yml)
npm run package:mac    # on a Mac only: release/ScrumControl-<version>-<arm64|x64>-mac.dmg and .zip (+ latest-mac.yml)

npm test               # vitest with fixtures, including the N2 read-only check and the one-write rule
npm run test:perf      # non-blocking perf lane: the N4/N5 budgets
npm run typecheck      # tsc for the Node side and the renderer
npm run icons          # rebuild assets/icons and assets/mac/icon.png from the SVG masters in assets/icon-src
```

One Scrum Control runs per data folder, and a dev run uses the same folder as the installed app
(`%APPDATA%\scrum-control`). So while the installed app is running, `npm run dev` ends at once
with a line that says so: quit the installed app first, or start the dev run on an isolated
profile (below) to have both side by side. Run these commands in a Windows terminal, not in WSL.

A dev run has its own AppUserModelID (`solutions.aidu.scrum-control.dev`), so the taskbar shows
it as "Scrum Control" with the app icon and it never claims the installed app's ID. Dev runs
before that used the installed app's ID, and Electron left a Start Menu shortcut behind that
still carries it: if the taskbar shows the installed app as "Electron" with Electron's logo,
delete `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Electron.lnk` (Electron writes it again,
with the dev ID, when a dev run shows a toast).

Useful flags when starting the app from a terminal (the view is one of `inbox`, `active`,
`projects`, `settings`; anything else means the default):

```powershell
ScrumControl.exe --show projects   # open on the Projects view
$env:CC_SHOW_WINDOW = 'inbox'; npm run dev   # the same through the environment, in a dev run
```

For checks that must not touch your own settings, start an isolated profile:

```powershell
$env:SCRUM_CONTROL_DATA_DIR = "$env:TEMP\sc-check"; npm run dev
```

The directory becomes the data dir (its own `settings.json`), the `scrum-control://` protocol is
not registered and the login item is not touched.

```
src/
├─ core/        pure TypeScript; never imports Electron
│  ├─ adapters/claude/   the only code that knows Claude Code's files and JSONL schema
│  ├─ registry/          sessions/*.json + PID/procStart liveness
│  ├─ state/             state machine, context pressure, subagent tree, aggregation
│  ├─ store/             SessionStore behind a repository interface
│  ├─ watch/             chokidar with a 250 ms trailing debounce
│  ├─ scrum/             per-project ai-scrum state, read through plugins/scrum-cockpit/hooks/scan.ts
│  ├─ repository/        the projects of the development folders and a project's detail
│  └─ hosts/             Windows and WSL roots, WSL liveness and path mapping
├─ main/        Electron: the window and its taskbar icon, toasts, window focus, IPC, settings, VS Code launch
├─ renderer/    React; a pure view, no filesystem access
├─ shared/      the IPC contract
└─ cli/         the command-line printout
```

The ai-scrum file formats are parsed by `plugins/scrum-cockpit/hooks/scan.ts`, one copy shared
with the mod and imported by relative path. A change to those formats in ai-scrum is a change to
`scan.ts`, and the mod's tests (`claude plugin test plugins/scrum-cockpit`) must still pass.

`npm test` includes the N2 check from the concept: no file's content, size or mtime changes after
a full pipeline run.

N4 (status change observed within 2 s of an append) runs in `npm run test:perf`, the non-blocking perf lane (see `CLAUDE.md`).
N5 (live tier under 2 s on a ~250 MB / 300-file tree) also runs in `npm run test:perf`.

## Test lanes

See the table in [CLAUDE.md](CLAUDE.md). On a pull request,
`.github/workflows/scrum-control-validate.yml` at the repository root runs typecheck and
`npm test` on Windows. A second job on a Mac builds the app and packs it for both Mac
architectures, unpacked and ad-hoc signed, and has `codesign` check the result; it runs no tests
and uploads nothing.

## Releasing

Merging into `main` releases, with no separate publish step.
`.github/workflows/scrum-control-release.yml` at the repository root runs on a push that touches
`apps/scrum-control/**`, `plugins/scrum-cockpit/hooks/scan.ts` or
`plugins/scrum-cockpit/types/index.d.ts`. It derives the version from the Conventional-Commit
subjects of the commits touching those paths since the last `scrum-control-v*` tag (`feat:` minor,
`<type>!:`/`BREAKING CHANGE` major, `chore:`/`docs:`/`ci:`/`test:`/`style:`/`build:` no release,
anything else patch), and publishes a GitHub release tagged `scrum-control-v<version>`, marked as
the repository's latest. The notes come from the
`## Unreleased` section of [CHANGELOG.md](CHANGELOG.md); a release with an empty section fails
rather than shipping without notes. See CONCEPT §9 for the full contract.

A release is built by two jobs, because each platform builds only on itself:

1. **Windows** (`scripts/ci-release.ps1`) runs the tests, bumps the version, pushes the release
   commit and the tag, builds the NSIS installer and creates the release as a **draft** with
   `ScrumControl-Setup-<version>.exe`, its `.blockmap`, `latest.yml` and `SHA256SUMS.txt`.
2. **macOS** (`scripts/ci-release-mac.ps1`) checks out that tag, builds
   `ScrumControl-<version>-arm64-mac` and `ScrumControl-<version>-x64-mac` as `.dmg` and `.zip`
   in one electron-builder run, adds them, the two `.zip.blockmap` files and `latest-mac.yml` to
   the draft, completes `SHA256SUMS.txt`, and only then publishes the release and marks it latest.

The app's self-update (`electron-updater`) reads the latest release: `latest.yml` and the
installer on Windows, `latest-mac.yml` and the zip for its architecture on a Mac. Publishing last
means no installed app is offered a version before its files are there. If the macOS job fails,
the release stays a draft and nothing updates; **Re-run failed jobs** on that run finishes it.
While the release commit is still the tip of `main`, **Re-run all jobs** or a manual run of the
workflow works as well: it deletes the draft and makes it again.

The Mac build is ad-hoc signed (`mac.identity: "-"` in `electron-builder.yml`) and not notarized:
there is no Apple developer account, no certificate and no secret in the lane. The dmg is what a
person downloads, the zip is what the self-update downloads.

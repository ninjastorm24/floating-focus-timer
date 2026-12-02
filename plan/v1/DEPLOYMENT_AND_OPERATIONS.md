# Electron delivery and operations

## Current state

The first Windows GitHub Actions build passed and uploaded its archive and checksum. The approved initial release target is Windows 11 x64. The shell pins Node 22.16.0, npm 11.8.0, TypeScript 7.0.2, Electron 45.5.0 and Forge 8.0.1. A host Node installation for developers is distinct from the Node runtime bundled inside Electron.

| Environment | Proposed configuration |
|---|---|
| Development | Windows interactive desktop, pinned Node and npm, committed package-lock.json, strict TypeScript. Define scripts for start, typecheck, test, package and make. |
| CI / staging | Clean Windows x64 runner for install, typecheck, tests, packaging and checksums. A clean standard-user Windows desktop verifies the archive offline. Use real displays for mixed-DPI and sleep checks. |
| Pilot / production | Extract the entire versioned Windows x64 ZIP and run its executable. Chromium, Electron's Node runtime, application assets and any required runtime libraries travel together. Release channel and signing are open under Q-03. |

## Planned repeatable build

Run these PowerShell commands from the project root. The npm lifecycle compiles main, preload and renderer code before packaging. Forge’s ZIP maker targets Windows. [Forge CLI](https://www.electronforge.io/cli) · [Forge ZIP maker](https://www.electronforge.io/config/makers/zip)

```powershell
node --version
npm.cmd --version
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
npm.cmd run package -- --platform=win32 --arch=x64
npm.cmd run make -- --platform=win32 --arch=x64
```

Use npm start for the interactive development shell. Run package to verify the unpacked application during qualification. Run make in a clean release workspace to produce the candidate under out/make/. Test the exact ZIP selected for delivery. Record commit, version, host Node/npm, Electron version, target architecture, checksum and smoke results. Sign before archiving when the channel requires it. Keep any signing credentials in the release job. Build-time downloads belong to development and CI. End users need neither npm nor a separately installed Node runtime.

### Local archive verification

From the project root on interactive Windows, extract the archive into a new directory and point the existing smoke harness at the extracted executable. This verifies the ZIP's contents and checks relaunch and process exit. The harness uses the developer's Node installation to drive the app. The clean offline desktop run is recorded independently.

```powershell
$version = (Get-Content -Raw -LiteralPath package.json | ConvertFrom-Json).version
$zip = "out/make/zip/win32/x64/Floating Pomodoro-win32-x64-$version.zip"
$staging = Join-Path (Resolve-Path out).Path ([guid]::NewGuid().ToString('N'))
Get-FileHash -Algorithm SHA256 -LiteralPath $zip
Expand-Archive -LiteralPath $zip -DestinationPath $staging
$exe = Join-Path $staging 'Floating Pomodoro.exe'
Get-AuthenticodeSignature -LiteralPath $exe
node tests/full-window.smoke.cjs $exe
```

Retain the checksum of the exact ZIP selected for the pilot. Archive checksums can differ between equivalent builds. Match the tested file by its recorded checksum before approval.

### GitHub Actions build

The Windows build workflow runs for changes pushed to main, pull requests targeting main and manual dispatch. Main runs retain the portable ZIP, the standalone installer and their SHA-256 sidecars as a commit-identified workflow artifact. Verify the selected file against its sidecar before running interactive checks. [Workflow](../../.github/workflows/windows-build.yml) · [GitHub artifact documentation](https://github.com/actions/upload-artifact/blob/main/README.md)

### GitHub Release workflow

Pushing a version tag matching `package.json` (`v<version>`) triggers `.github/workflows/release.yml`. Its `build` job runs with read-only permissions on `windows-2025`, verifies the tag matches `package.json`, runs typecheck, unit tests and Forge make, stages space-free release asset names (`Floating-Pomodoro-win32-x64-<version>.zip`, `Floating-Pomodoro-<version>-Setup.exe`) with LF-terminated `.sha256` sidecars and generated release notes (staging artifact retention: 7 days). Its `publish` job verifies those checksums with `sha256sum -c` and publishes the GitHub Release using `gh release create` with `contents: write`. Its `prune` job automatically retains only the latest 4 published GitHub Releases (deleting older release entries and binaries while preserving git tags), and can also be triggered on demand via `workflow_dispatch`. [Release workflow](../../.github/workflows/release.yml)

### Installer verification

Forge builds Squirrel.Windows output in `out/make/squirrel.windows/x64/`. The end-user asset is the versioned Setup executable. Forge also emits `RELEASES` and a full NuGet package. Those files are for the Squirrel update feed. No updater is configured. [Squirrel.Windows maker](https://www.electronforge.io/config/makers/squirrel.windows)

Before offering Setup, verify its checksum on a disposable Windows 11 x64 machine. Run Setup as a standard user, launch the installed app from Start, exercise the timer including floating and relaunch, then uninstall from Windows Settings. Verify that the installed entry and installer-created shortcuts are removed.

## Release and recovery

### Staged Windows 0.1.0 candidate

Use the hosted Windows x64 ZIP from commit `0bacc22`. It is 158,471,709 bytes and has SHA-256 `e4bad1e78b2063ed4aca77cd75ae2a0027930e0bd4881eb0bfb0af78c1d930a4`. The executable is unsigned. The archive passed checksumming and a local packaged smoke test. The owner reported the requested offline workflow passed. Keep the ZIP and its checksum sidecar together. [GitHub Actions build](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46586551912)

For a public release, the owner selects the channel and signing policy, reviews the open qualification items and records the release decision. If the executable is signed or rebuilt, record a new checksum and verify the exact archive created from the new executable. Keep the previous tested archive available for recovery.

### Operations

- **Promotion.** CI checks every change. Stage one checksum-identified archive for the pilot. Confirm Q-03 and verify the staged artifact as a standard user before external distribution.
- **Monitoring.** Collect voluntary reports with version, Windows build, display scaling, phase and reproduction steps. Keep timer history, personal content and other windows’ titles out of routine diagnostics.
- **Servicing.** Track Electron updates and their bundled Chromium and Node fixes. Rebuild using pinned inputs, repeat qualification and retain the last verified archive. Record any native clock binding and its ABI verification alongside the runtime.
- **Rollback.** Withdraw the affected version, close the app, extract a prior verified archive into a fresh folder and check the hash and P0 journey. For the first release, rehearse withdrawal and removal of the extracted folder after exit.
- **Recovery.** Preserve released archives, checksums, revisions and build records. Session data lives in main memory. Closing ends a focus block. Chromium may create runtime profile files. They are outside the session model and must contain no timer history. Database migrations and user-data restoration are inapplicable.

[Release checks](TEST_STRATEGY.md) · [Security and performance](SECURITY_AND_PERFORMANCE.md) · [Distribution decision](RISKS_AND_OPEN_QUESTIONS.md)

# Code Signing Setup (SignPath Foundation)

**Status:** Saved for later — `CODE_SIGNING_POLICY.md` is already published on `main` (`ebeea9a`) and linked from `README.md`.

When the owner says they are ready to enable Windows code signing ("I want to do code signing" / "code sign policy"), follow this checklist.

## 1. Already Done in the Repository

- [CODE_SIGNING_POLICY.md](../CODE_SIGNING_POLICY.md) exists on `main` with scope (`Floating Pomodoro.exe` and `Floating-Pomodoro-<version>-Setup.exe`), GitHub Actions provenance (`.github/workflows/release.yml`), HSM key custody, `@ninjastorm24` roles, and privacy statement.
- [README.md](../README.md) links to `CODE_SIGNING_POLICY.md`.
- Public MIT license and tagged GitHub Releases (`v1.0.2+`) are already published via GitHub Actions.

## 2. Owner Action Required (SignPath Foundation Application)

1. Confirm GitHub 2FA (MFA) is enabled on `@ninjastorm24`.
2. Apply for free open-source EV code signing at **https://signpath.org/** using:
   - **Repository:** `https://github.com/ninjastorm24/floating-focus-timer`
   - **License:** MIT
   - **Existing release:** `https://github.com/ninjastorm24/floating-focus-timer/releases/latest`
   - **Code Signing Policy URL:** `https://github.com/ninjastorm24/floating-focus-timer/blob/main/CODE_SIGNING_POLICY.md`
   - **Build system:** GitHub Actions (`.github/workflows/release.yml`)
   - **Artifacts to sign:** `Floating Pomodoro.exe` and `Floating-Pomodoro-<version>-Setup.exe`
3. After approval, configure in GitHub → **Settings → Secrets and variables → Actions**:
   - Secret: `SIGNPATH_API_TOKEN`
   - Variable: `SIGNPATH_ORGANIZATION_ID`
4. Note the SignPath `project-slug` and `signing-policy-slug` from the SignPath dashboard.

## 3. Agent Implementation Steps Once Approved

1. Update `.github/workflows/release.yml` (`build-windows` job):
   - Upload unsigned Windows build artifacts via `actions/upload-artifact` (capture `outputs.artifact-id`).
   - Submit signing request via `signpath/github-action-submit-signing-request` (pin commit SHA matching repo workflow convention) with `api-token`, `organization-id`, `project-slug`, `signing-policy-slug`, `github-artifact-id`, `wait-for-completion: true`, and `output-artifact-directory`.
   - Recompute `.sha256` sidecars on the **signed** `Floating-Pomodoro-<version>-Setup.exe` and `Floating-Pomodoro-win32-x64-<version>.zip` before publishing.
2. Update `CODE_SIGNING_POLICY.md`:
   - Change `**Status:** Pending SignPath Foundation Approval` → `**Status:** Active`.
3. Update `README.md` and `.github/workflows/release.yml` release notes:
   - Add required attribution text: `"Free code signing provided by SignPath.io, certificate by SignPath Foundation"`.
   - Remove the Windows SmartScreen unsigned-binary caveat (keep the macOS Gatekeeper note unless Apple Developer ID notarization is also added).
4. Run `npm.cmd run check:plan-sync`, update `plan/` handoff/progress, commit, and cut a tagged release to verify signed downloads.

# Code Signing Policy

**Status:** Pending SignPath Foundation Approval

Official Windows release binaries for **Floating Pomodoro** are intended to be signed using free code signing provided by [SignPath.io](https://signpath.io/), with certificates issued by the [SignPath Foundation](https://signpath.org/).

## Why Signing Matters

Authenticode code signing identifies the official publisher (**SignPath Foundation**) and lets Windows verify that downloaded binaries have not been modified since they were built from this repository.

## Scope of Signed Artifacts

Signing applies strictly to official Windows release artifacts built from this repository:

- `Floating Pomodoro.exe` (inside the Windows x64 portable ZIP and installer)
- `Floating-Pomodoro-<version>-Setup.exe` (Windows x64 Squirrel installer)

Unrelated third-party tools or dependencies are not signed under this policy.

## Build and Release Provenance

- **Trusted build system:** Official releases are built exclusively on GitHub-hosted runners using the public workflow in [.github/workflows/release.yml](.github/workflows/release.yml).
- **Origin verification:** Release builds are triggered only from annotated version tags (`v*`) matching `package.json`, and SignPath verifies the repository, workflow, and commit provenance.
- **Key custody:** Private signing keys are generated and stored exclusively inside SignPath Hardware Security Modules (HSMs). Project maintainers never have direct access to private key material.

## Team Roles & Responsibilities

- **Committers & Reviewers:** `@ninjastorm24` — maintains the codebase, reviews contributions, and validates automated tests (`npm run typecheck`, `npm test`, and packaged smoke checks).
- **Release Approvers:** `@ninjastorm24` — reviews release contents and approves production signing requests in SignPath.

All maintainers with repository commit, administrative, or SignPath approval permissions use Multi-Factor Authentication (MFA) on both GitHub and SignPath.

## Privacy Policy

This program does **not** transfer user data, tasks, focus history, or personal API keys to SignPath or any third party. As documented in [SECURITY.md](SECURITY.md), all focus data stays local in SQLite, and outbound network requests occur only to Google's Gemini API when a user explicitly submits a prompt or clicks **Find working models** in the optional AI Planner using their own API key.

## Reporting Security Issues or Compromise

To report a suspected vulnerability or compromised binary, follow [SECURITY.md](SECURITY.md).

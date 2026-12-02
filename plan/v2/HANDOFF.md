# Handoff · v2

## Current state · 2026-12-02

**All v2 features and automated tests are done, and `v0.2.0` is live on GitHub Releases:**
- [Floating Pomodoro v0.2.0](https://github.com/ninjastorm24/floating-focus-timer/releases/tag/v0.2.0) (`d487216`, Release run `46856223202`, Windows build run `46856155568`)
- `Floating-Pomodoro-win32-x64-0.2.0.zip` — SHA-256 `e41b342a94d2255ac058b65af554df01b2d2385d0c7aad3962bddabb682fe5d1`
- `Floating-Pomodoro-0.2.0-Setup.exe` — SHA-256 `e2041e00701b288bd472a599bf206d4758dafa2e80cf3b6750a6d71f03b1dc8b`

### Track summary
- **Dev track (`4 / 4` Done):** `TASK-013` (`310e2d5`), `TASK-014` (`2a62dc0`), `TASK-015` (`918c247`), `TASK-016` (`50c4932`)
- **Test track (`3 / 4` Done, `1` In Progress):**
  - `TASK-017` (`132dfc8`), `TASK-018` (`cc961cf`), `TASK-019` (`a22e2e5`) — **Done**
  - `TASK-020` — **In Progress** (all automated checks + CI release complete; only manual/hardware/signing items remain)

## Remaining manual / hardware / policy items (`TASK-020`)

1. Test `Floating-Pomodoro-0.2.0-Setup.exe` (install, Start menu launch, uninstall) and portable ZIP offline run on a disposable Windows desktop.
2. Capture exact Windows installer warning text / Protection History entry and decide signing policy (`Q-03`).
3. On an isolated Windows machine / dual-monitor setup: record live sleep/wake & civil-time edit clock readings (`TASK-003`), mixed-DPI secondary-monitor unplug (`TASK-007`), cold-start time, and optional Narrator check (`TASK-008`).

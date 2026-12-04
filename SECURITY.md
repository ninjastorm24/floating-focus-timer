# Security and Privacy Policy

## Local Storage, Network Use, and API Keys

- **Offline by default:** Core features (Focus Timer, Daily Tasks and notes, completion chime/notifications, History, CSV export, JSON backup/restore, and the compact floating pill) store all data locally in SQLite under your user profile and make zero network requests. There are no user accounts, analytics, or background telemetry. JSON backups include only planner data (tasks, notes, completed sessions, cycle position, and import receipts) and never export API keys or device preferences.
- **Optional AI Planner (BYOK Gemini):** Outbound HTTPS requests are made only to `https://generativelanguage.googleapis.com` when you explicitly send a prompt in **AI Planner** or click **Find working models** in the **Gemini API Settings** modal. Requests use `x-goog-api-key` with redirects disabled and send only your conversation turns, active draft context, target date, and configured Pomodoro length—never your SQLite database or unrelated tasks.
- **Encrypted key storage:** When you save a Gemini API key, Electron main encrypts it using Windows DPAPI (on Windows) or macOS Keychain (on macOS) via `safeStorage` and writes only opaque ciphertext (`gemini-api-key.enc`) inside your user profile. If OS encryption is unavailable, the app refuses plaintext disk writes and offers an explicit session-only memory option. Keys are never returned to the renderer after submission and are redacted from error messages.

## Reporting a Security Issue

For a suspected vulnerability in Floating Pomodoro, use [GitHub's private reporting form](https://github.com/ninjastorm24/floating-focus-timer/security/advisories/new) if the repository exposes it. If the form is unavailable, open an issue asking the maintainer for a private contact method. Keep vulnerability details and proof of concept out of public issues.

In the private report, include the app version or commit, whether you used the ZIP, DMG, or installer, OS version (Windows or macOS), the affected behavior, and steps to reproduce it. Redact API keys, secrets, and personal data. Use [regular issues](https://github.com/ninjastorm24/floating-focus-timer/issues) for ordinary defects.

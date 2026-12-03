# Floating Pomodoro · UI and UX audit

**3 December 2026 · Windows desktop · 1.0.1 development build**

**Make it easy to answer “What am I doing next, and how do I start?”** The desktop timer already has a distinctive identity. The larger opportunity is to carry that clarity through the rest of the experience. On a narrow window, the user sees four performance metrics before they can add their first task. After a successful AI import, the explanation of how to do the task disappears. Fixing those two moments would make a larger difference than adding another dashboard card.

## What I inspected

I audited the working tree based on `4afcf07`, including the in-progress History redesign. I ran the app with a disposable profile, reviewed live captures of Dashboard, AI Planner and History, and exercised key setup, model selection, a two-topic SMC conversation, draft editing, partial import, float/expand and offline relaunch. The provider was mocked and the populated History screen used the temporary demo dataset. I also reviewed task dialogs, timer phases, storage/import behavior, release copy, keyboard handling and responsive styles. The desktop renderer measured 1162 × 762 CSS pixels. I emulated 720 × 560 and 360 × 560 for the layout comparison.

All 57 unit tests and the instrumented development AI Planner smoke passed. These findings combine directly observed behavior with design judgments. Packaged acceptance, Narrator, physical mixed-DPI monitors and usability sessions with first-time users remain separate checks. [UI smoke](../../tests/ai-planner-ui.smoke.cjs) · [Release roadmap](IMPLEMENTATION_PLAN.md)

## Changes I would prioritize

### 1. Put the work above the statistics on narrow windows

**High impact · modest layout change.** On an empty Dashboard, I measured the top of each control before scrolling. A 360-pixel-wide window spends 332 vertical pixels on four zero-valued KPI cards. Even the first task action is off screen.

| Viewport | Add Task | Timer Start |
|---|---:|---:|
| 1162 × 762 | 215 px | 532 px |
| 720 × 560 | 358 px | 755 px |
| 360 × 560 | 616 px | 1080 px |

Below the two-column breakpoint, put the date, a compact timer with Start/Resume, and Daily Tasks first. Move the statistics below the work area. On an empty day, place **Add a task** and a secondary **Plan with AI** link directly inside the list. Hide the vacant task-detail panel until a selection exists. Keep the desktop side-by-side arrangement, where both actions already fit.

**Acceptance:** At both narrow sizes, the primary timer action and the first task action are visible without scrolling. An active break exposes its countdown and Skip break in the same place. Verify with a full task list as well as a fresh profile. [Dashboard markup](../../src/renderer/index.html) · [Responsive layout](../../src/renderer/timer.css)

### 2. Make selection, active focus and keyboard focus agree

**High impact · small interaction fix.** A selected unfinished task gets the badge **Focus** even while the timer is ready or another run is active. After an AI import, the code selects the first *newly imported* ID for details, then sends keyboard focus to the first row in the list. Existing tasks sort first by creation time. These cues can point to different tasks. The focusable row also exposes `aria-pressed` on a list item.

Give **In focus** exclusively to the task attached to the current run. Show ordinary selection through a row highlight and an accessible selection control. One practical structure is a list item containing a named task-selection button and a separate completion control. Restore focus by task ID after import or re-render. Keep direct access to Edit and put infrequent Move/Delete actions in an accessible menu if the row feels cramped.

**Acceptance:** With task A running, import B into a nonempty day. B receives keyboard focus and its details are visible. A retains the running indicator and countdown. A keyboard or Narrator user can distinguish selecting B from completing B. [Planner rendering and import handler](../../src/renderer/index.ts) · [Task ordering](../../src/main/storage.ts)

### 3. Simplify Gemini setup and keep feedback beside the action

**High impact · small UI and copy changes.** The unconfigured planner shows **Add API Key** in the header, an **API Settings** banner, sample prompts, an empty draft, a zero total and a disabled import action. After the mocked reply, the fixed bottom-right toast visually covered part of the import button. Pointer events pass through the toast, but the label becomes hard to read.

Use one prominent setup action in the conversation pane and a quiet Settings entry in the header. Let the empty draft explain the destination in a single line. Reveal the count and import action when suggestions arrive. Announce “2 tasks ready” beside the draft heading using the existing live-region pattern. Keep the selected count, focus minutes and destination together beside Import. Explain model discovery at the button itself: “Checks available models with Google.” That request is separate from sending a conversation.

**Acceptance:** From a fresh profile, a user can say what setup is required and what leaves the device before sending. A two-task reply leaves the import action fully readable. A rejected key leads straight back to key settings and preserves the typed idea. Update the public “zero … network requests” claim when releasing the online planner, as already tracked under TASK-028. [Planner and settings](../../src/renderer/index.html) · [Feedback positioning](../../src/renderer/timer.css) · [Current release copy](../../README.md)

### 4. Give History one clear question per chart

**Medium impact · modest presentation change.** The populated view offers weekly KPIs, a focus-minute trend, seven selectable day bars, per-task rows and a Focus Mix donut. Different session lengths make both minutes and session counts useful, but the charts ask the reader to reconcile the units. On an empty week, the same surfaces show seven zeros, a flat line, a hollow donut and two demo entry points.

Make the seven-day chart the main interaction. Default to minutes, label the unit on the chart and offer a Sessions toggle. Keep the selected-day list with exact values. Show the mix only when there are multiple contributors to explain. An empty week needs its date range, one sentence about completed sessions and **Start focusing**. When removing demo mode under TASK-028, remove the demo invitation in the donut legend too.

**Acceptance:** A week with one 50-minute run and a week with two 25-minute runs show the same total minutes and different session counts. Switching the unit retains the selected day. A zero-data week has one clear way to begin. [History chart rendering](../../src/renderer/index.ts) · [Existing release task](IMPLEMENTATION_PLAN.md)

### 5. Tighten the visual system around the countdown

**Medium impact · incremental styling.** Keep the orbit-clock mark, violet action color, dark compact pill and strong countdown numerals. On the full Dashboard, the sidebar wave, timer wave, progress strip, KPI badges and Weekly Insight chart all compete for attention. Several metadata labels are 10–11 px. The 11 px AI disclosure color computes to **3.58:1** against white, and the keyboard-hint color to **3.14:1**. Both fall below the 4.5:1 normal-text contrast benchmark even on white.

Keep the wave on the timer as the signature detail. Use neutral surfaces for summaries, reserve saturated violet for a primary action or selection, and use the existing teal break treatment consistently. Start with three text roles: 14 px working text, 12–13 px supporting text and 18–22 px section headings. Keep the countdown as the deliberate exception. Use shared tokens for those roles and test contrast against each actual surface. In the compact pill, preserve stable positions for pause/resume and expand across focus and break. Review hit areas independently of icon sizes.

**Acceptance:** The privacy notice, timer phase, draft totals and keyboard hints remain readable at 100% and 150% Windows scaling. Check keyboard outlines, reduced motion and forced colors in both windows. For small controls, check target dimensions and spacing against WCAG’s 24 CSS pixel criterion and its exceptions. [Styles and compact overrides](../../src/renderer/timer.css) · [W3C contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [W3C target-size guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)

## Features worth adding

| Rank | Feature and first usable version | Value, cost and guardrail |
|---|---|---|
| **1** | **Keep the next step with the task.** Import “Mark two order-block examples on a chart” as an editable note. Show it in selected-task details and allow manual tasks to have a note too. | Closes a gap visible in the SMC journey. The draft has a learning step, while the task record keeps title, date and estimate. Medium effort across SQLite migration, IPC, import and UI. Verify old tasks open with an empty note and an imported note survives relaunch. [Import contract](DATA_MODEL_AND_API.md) |
| **2** | **Daily focus budget.** Enter “50 minutes available” for a day. While reviewing a draft, show “75 min selected · 25 min over” and let the user adjust it. | Turns an existing total into a planning decision. Medium effort. Start with focus minutes, label breaks separately, and calculate locally using the displayed session duration. Specify how already-planned unfinished work counts before persisting a daily budget. |
| **3** | **Repeat a study routine.** Save a small set of task titles, notes and estimates as a local template. Preview the destination date and select which tasks to add. | Useful for recurring study or review days and works offline. Medium effort. Reuse reviewed batch creation where appropriate, and make double submission safe. Try this after notes are settled. |
| **4** | **Plan versus actual.** For a finished task, show estimated Pomodoros, completed runs and actual focus minutes together. | Helps users calibrate the next estimate using data the app already captures. Start with selected-task details. Sessions can vary from 5 to 50 minutes, so deriving actual minutes from run count would be misleading. [Planner and History data](../v2/DATA_MODEL_AND_API.md) |

I would prototype **task notes first**. Someone can already ask Gemini for a better breakdown. Carrying that breakdown into tomorrow’s offline focus session makes the existing feature more useful with every import.

## Delivery and validation

1. **For 1.0.1 review**, try the narrow Dashboard reorder, imported-row focus correction, contrast fixes and inline draft feedback. Fold release-copy and demo cleanup into the existing release task. These are audit recommendations awaiting prioritization.
2. **For the next feature increment**, build one end-to-end task note across AI draft, manual edit, import, dashboard and relaunch. Prototype the budget using the same 50-minute scenario before committing to its storage model.
3. **Run a short task-based review.** Ask a first-time user to start an empty-day focus session at 360 × 560, turn the two SMC topics into a 50-minute plan, import just one task and return to it after relaunch. Ask them to identify which task is running, what to do next and how many minutes they actually focused. Record missed actions, scrolling, wrong-row edits and the words they use. Repeat with keyboard-only navigation, a nonempty day and a non-default Pomodoro length.

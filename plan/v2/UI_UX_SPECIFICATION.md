# Ui Ux Specification · v2

## Version 2 · Planner and History

A slim left sidebar navigates between Dashboard (`Daily tasks`) and History while preserving any active timer (with a live timer pill when browsing History). Dashboard opens a hero header with date controls, four SQLite-backed KPI summary cards (Focus Time, Completed Tasks, Current Streak, Pomodoros), a Daily Tasks card with inline completion checkboxes and integrated icon-labeled selected-task actions (Start focus, status toggle, Edit, Move, plus a right-aligned trash-icon Delete button), the full timer card side-by-side (with icons on all controls including Skip break), and an embedded Weekly Insight chart. History opens a Monday-to-Sunday chart with week navigation; selecting a bar opens that day's task breakdown. The floating compact view stays an ultra-compact dark pill showing phase, countdown, primary control, Skip break (during breaks), and Expand.

The dashboard date picker selects a planner day. Add and Edit support estimate presets, a stepper and a duration preview. Move uses an inline calendar. Delete opens a confirmation dialog showing whether past completed sessions stay in History or whether an active focus timer will continue as standalone focus, with Cancel focused by default. Ctrl+N opens Add from the planner, pressing Delete on a focused task row opens Delete confirmation, Esc cancels, and Ctrl+Enter submits an open task dialog.

## Focus and break controls

In the full window, show the duration selector and four cycle positions with their projected breaks. Changing duration updates the preview. During focus, both windows show the countdown and cycle position. At expiry the visible timer immediately shows Short break or Long break and its countdown. Offer pause/resume and Skip break. At break expiry or skip, show Ready and wait for Start. Switching tasks or views preserves the active run and cycle position.

## App identity

Use the shared violet orbit-clock [mark](../../assets/mark.svg) in the title bar and the horizontal logo in the Dashboard and History sidebar. The light-background [horizontal logo](../../assets/logo.svg) includes the product name. Standalone [icon exports](../../assets/icons/) cover Windows shell sizes and larger artwork up to 1024 px.

# Risks and open questions

TASK-001 resolved the pilot platform and first-release scope. Q-03 through Q-05 track outstanding release and verification details.

| ID | Decision needed | Working assumption and impact if wrong | Owner and decision point |
|---|---|---|---|
| Q-01 · Resolved | First platform and visual reference | Windows 11 x64 and the desktop mockup. The available shell smoke-test machine is build 26300.10075. Record the actual pilot machine build during qualification. | Product owner, DEC-009. |
| Q-02 · Resolved | Timer and first-release scope | Fixed 25 minutes, six placements, pause/resume, expand with time preserved and silent completion. Custom duration, ring and automatic breaks are deferred. Sleep counts while running and relaunch starts fresh under the existing lifecycle assumptions. | Product owner, DEC-009. |
| Q-03 | Who owns release, where may the binary be distributed and what signing or installer policy applies? | A self-contained x64 archive is proposed for staging. Managed desktops or a storefront may require a different package and signing process. | Release owner, resolve before external distribution in TASK-009. |
| Q-04 · Rights open for future reuse | May either historical reference image be redistributed? | The owner removed both images from the current tree. Older commits still contain the files. | Product owner before reusing or redistributing either image. |
| Q-05 | Which devices and participants are available for release and pilot checks? | Plan assumes a standard-user Windows machine, mixed-DPI displays, sleep testing and five consenting intended users. Missing access limits verification and pilot conclusions. | QA lead before TASK-008, product owner before TASK-010. Record equipment and recruitment gaps. |

## Risk register

| ID / type | Trigger and consequence | Mitigation and verification |
|---|---|---|
| R-01 · Product | Picking the wrong reference could deliver an overlay where users expect a web timer. | The owner selected the desktop reference in DEC-009. Check the resulting workflow with users in TASK-010. |
| R-02 · Technical | Counting ticks accumulates drift across blocked UI or sleep. Repeated callbacks could announce expiry twice. | Deadline-based calculation with an injected clock, one completion transition, T-01, T-02 and real resume T-05. |
| R-03 · Technical | A stale Electron display ID or mixed DPI places Expand off-screen. | Re-read work areas, remeasure, clamp and fall back to full view on failure. Test negative origins and unplug in T-03 and T-05. |
| R-04 · Usability | Topmost windows can cover content or steal input. Tiny icon controls may be inaccessible. | Six placements, named controls, passive updates and reachable expansion. Check with an ordinary editor, keyboard and Narrator in T-04 and T-06. |
| R-05 · Delivery / security | An unsigned or stale self-contained package can fail organizational policy or ship an old runtime. | Resolve Q-03, lock inputs, apply servicing updates, record hashes, smoke-test and retain rollback artifacts. |
| R-06 · Dependency | TASK-002 pinned the toolchain, established Git and verified the package. Future Electron upgrades must preserve the clean install and packaged launch. | Rerun npm ci and the Windows smoke check after toolchain changes. Identify the exact source revision at release packaging. |
| R-07 · Business | There is no evidence yet that users value the overlay or the planned timer rules. | Validate with the task-based pilot and next-session intent measure, then prioritize follow-up from observed needs. |

Electron adds two release risks. A renderer with excessive preload privileges could access desktop capabilities, so T-07 verifies sandbox settings, trusted IPC senders and allowed actions. The Chromium runtime adds startup, memory and package overhead for a small utility. T-08 measures the complete process tree and TASK-009 records the archive size. Native Linux Wayland compositors restrict the placement assumed by FR-004. Qualify any additional OS separately before expanding the Windows pilot. [Electron BrowserWindow](https://www.electronjs.org/docs/latest/api/browser-window)

For a newly discovered defect record affected version, reproduction, expected and observed result, severity, task and latest retest in [Progress](PROGRESS.md). Resolve policy choices in the [decision log](DECISION_LOG.md).

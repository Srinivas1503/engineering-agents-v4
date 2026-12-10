# Form Helper progress

## Completed

| Work | Status | Result |
| --- | --- | --- |
| Planning | Complete, 2026-12-10 | Reviewed AGENTS.md and REQUIREMENTS.md in full. Inspected the extension directory and created [PLAN.md](PLAN.md) and this log. |
| Phase 1 · Extension foundation | Implemented, 2026-12-10 | Added the MV3 worker, side panel and five-section navigation, on-demand main-document connection, validated messages and storage, reusable field exclusions, clear-data control, and local fixture. Real Chrome verification is pending. |
| Phase 1 review | Complete, 2026-12-10 | Reviewed the implementation against AGENTS.md, REQUIREMENTS.md and PLAN.md. Fixed stale selection results, gesture routing across frames and pages, connection targeting after tab switches, and unsaved exclusions being overwritten by another panel. Reduced panel refreshes for unrelated tab state and added tab replacement cleanup. |

## Pending phases

| Phase | Work | Status |
| --- | --- | --- |
| 2 | Page Calculator | Pending |
| 3 | Reference Profile Manager | Pending |
| 4 | Smart Verification Checklist | Pending |
| 5 | Form Difference Checker and Checkpoints | Pending |
| 6 | Scroll Map | Pending |
| 7 | Integration, security, performance and compatibility testing | Pending |

## Testing results

| Check | Result |
| --- | --- |
| Planning document review | Checked the plan against the seven required phases, five modules, privacy and storage rules, testing requirements and documentation deliverables. |
| Automated Phase 1 checks | Passed 46 assertions in a dependency-free JavaScript harness. Checked the manifest, permission list, panel resources and local fixture, then exercised worker, content and panel code against mocked Chrome and DOM APIs. Covered message validation, settings and storage clearing, simulated worker restart, tab/document isolation and invalidation, eligibility checks and built-in and custom exclusions. |
| Automated Phase 1 review checks | Passed 70 assertions. Rechecked the manifest, permissions, local fixture, worker, panel and DOM logic with mocks. Regression checks covered missing or mismatched page and frame information, expired and consumed gestures, corrupt exclusion settings, invalidation after saving exclusions, the full documented exclusion-list size, tab replacement and switching, and preserving drafts across panels. |
| Manual Chrome tests | Not run. No browser session was available within the project scope. [README.md](README.md) contains the manual checks. |
| Untested scenarios | Unpacked Chrome installation, real toolbar and file URL permissions, browser context-menu selection and focus, real worker suspension and browser restart, visual rendering, and native form submission. Phases 2–7 are pending. |

## Phase 1 acceptance

| Criterion | Status |
| --- | --- |
| Load unpacked in Chrome without errors or build steps | Manifest and referenced entry points checked. Chrome load pending. |
| Open the panel, show all five pending sections and explain unsupported pages | Panel navigation and unsupported-page message verified with mocks. Chrome UI check pending. |
| Retain temporary state across a worker restart and isolate documents | Verified with mocked worker recreation, tab switching, navigation and replacement. Native Chrome lifecycle check pending. |
| Clear extension records | Verified for session records, local exclusions and the connected observer in the mocked flow. |
| Identify which text and field selections provide a trustworthy Chrome gesture | Browser check pending. Automated coverage verifies rejection of missing, mismatched, expired and consumed gesture evidence. |
| Exclude built-in and user-defined fields before data can reach storage or display | Verified in the mocked diagnostic. It uses selection positions and field metadata and stores or displays only eligibility status. Native control coverage remains pending. |

## Known issues and open decisions

- The Phase 1 context menu returns eligibility only. Validate Chrome's real gesture and supported source types before any feature accepts page selections. Missing or ambiguous sources are rejected, including when Chrome omits the page URL. The check currently covers the main document and excludes selections spanning multiple text nodes.
- Field exclusions use exact, case-sensitive IDs and names, plus best-effort detection from field types, labels and metadata. Chrome may suppress the selection menu for some control types.
- Establish the form-targeting behavior on pages with several forms and verify how unrelated same-document navigation invalidates snapshots.
- Confirm calculator number-format and percentage conventions, saved-profile edit behavior, checklist scope, and scroll coverage behavior when layouts change substantially. The proposed defaults and trade-offs are in [PLAN.md](PLAN.md).

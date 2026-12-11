# Form Helper implementation plan

[REQUIREMENTS.md](REQUIREMENTS.md) is the source of truth. Implement one phase at a time when requested. Add files as their phases need them and record actual test results in [PROGRESS.md](PROGRESS.md).

## Proposed project structure

```text
manifest.json
background.js
content.js
sidepanel.html
sidepanel.css
sidepanel.js
storage.js
features/
  calculator.js
  references.js
  verification.js
  form-differences.js
  scroll-map.js
test-page.html
README.md
```

| File | Responsibility |
| --- | --- |
| `manifest.json` | Declare the MV3 worker, side panel and required permissions. Introduce permissions with the phases that use them. |
| `background.js` | Register the context menus, handle user-triggered injection, route actions and validate their tab and document context. Coordinate shared state updates that could race across tabs or panels. |
| `content.js` | Read the authorized document on demand. Validate selection provenance, apply shared field exclusions, read supported controls and supply labels and field identity. Handle field navigation and live scroll geometry where needed. |
| `sidepanel.html`, `sidepanel.css`, `sidepanel.js` | Provide the compact five-section UI and bind controls, tab changes, status messages and data clearing. Render captured and user-entered text with safe DOM APIs. |
| `storage.js` | Validate storage records and centralize session and local storage keys, updates and clearing. |
| `features/calculator.js` | Parse and validate operands, perform calculations and manage the shared calculator list in the panel. |
| `features/references.js` | Manage profiles, active selection, staged reference captures and explicit persistent saves. |
| `features/verification.js` | Resolve reference field candidates, compare strings, generate deterministic results and maintain checklist counts and invalidation. |
| `features/form-differences.js` | Manage baselines and named checkpoints, compare field records and present changes. |
| `features/scroll-map.js` | Render the schematic and viewport, display progress and viewed ranges, and request navigation from the panel. |
| `test-page.html`, `README.md` | Provide the fictional local fixture and maintain installation, usage, test, permission, privacy and limitation guidance as features ship. |

### Permissions, capture and state

- Start with `sidePanel` and `storage`. Add `contextMenus`, `activeTab` and `scripting` when the capture flow needs them. Use Chrome's user-granted tab access and on-demand injection. Prompt the user to invoke Form Helper on the target tab when access is missing.
- Check the originating tab, frame, document and DOM source before accepting a context-menu selection. Treat Chrome's raw selection payload as untrusted and avoid storing or displaying it. Re-read only an eligible selection from its verified source. Apply the same exclusions to field selections and form snapshots before reading values. Honor identifiable password, OTP, CVV, payment card credential and file controls, and user-defined field exclusions. Reject capture if the source cannot be determined safely.
- Use `chrome.storage.session` for the shared calculator, working reference profiles, active profile and temporary capture drafts, and for document-scoped verification, form and scroll state where needed. Use `chrome.storage.local` for explicitly saved profiles and necessary settings such as field exclusions. Keep changes to a saved profile in the working copy until the user explicitly saves again.
- Treat profiles and the calculator as shared across tabs. Scope page-derived sessions to the tab and document, and key form data to the captured form within that document. Validate identity on each page action, clear stale pending selections and handle tab close and navigation. Important session data must survive a worker suspension.
- Validate message shape, expected sender/context and storage records. Use a common clear-data flow to remove session and local records, clear pending UI state and stop active observers or writes that could repopulate cleared state. Keep processing local and leave page values and form submission untouched.

## Phases and acceptance criteria

### Phase 1 — Extension foundation

- Add the MV3 manifest, worker, side panel shell, storage and message boundaries, and local fixture. Establish tab and document identity, the shared exclusion rules and the capture eligibility check. Provide a panel control to manage additional field exclusions. Validate the context-menu flow with a small in-scope browser check before relying on it in feature phases.
- **Acceptance.** Chrome loads the folder unpacked without errors or build steps. The panel opens and represents pending sections accurately. Unsupported pages yield a clear message. Temporary state survives a worker restart, document-scoped state is isolated, and clearing extension data removes the corresponding records. The browser check records which page-text and field selection paths can establish a trustworthy source. Built-in and user-defined exclusions prevent ineligible values from reaching storage or display.

### Phase 2 — Page Calculator

- Add the **Add to Calculator** action and manual entry. Parse common currency, grouping and decimal formats with explicit validation. Show operand order for difference, division, percentage and unit price, and label the inputs to operations that need two operands.
- **Acceptance.** Numbers can be collected from supported selections across tabs and entered manually. Users can edit, remove and clear operands. Sum, average, difference, multiplication, division, percentage and unit price produce correct results for fictional inputs. Results can be copied from an explicit panel action. Invalid, ambiguous and empty input, insufficient operands and division by zero receive clear feedback. Excluded fields cannot populate the calculator.

### Phase 3 — Reference Profile Manager

- Add profile and custom key-value field editing, active profile selection, explicit local saves and the **Save as Reference Value** action. Stage eligible page text for the user to assign to a reference field.
- **Acceptance.** Users can create, rename, switch and delete multiple profiles and add, edit and remove custom reference fields. The active profile is visible. Manual and eligible page selections can populate fields. Temporary profiles and unsaved edits disappear after the browser session. Explicitly saved profiles reopen in a new session and can be deleted. Captures from excluded fields are rejected.

### Phase 4 — Smart Verification Checklist

- Add **Verify Against Reference**. Suggest a field only when a simple label or input-name match identifies exactly one candidate. Offer manual field selection and compare values as strings with optional case and whitespace handling.
- **Acceptance.** The checklist shows expected and actual values, Matched, Mismatched or Not verified status, a deterministic explanation and accurate counts. Leading zeros remain meaningful. Users can choose a field when matching is uncertain, remove individual results and clear the checklist. Switching profiles or editing or deleting the relevant reference value invalidates affected results across tabs. Later page edits do not change recorded actual values.

### Phase 5 — Form Difference Checker and Checkpoints

- Read supported standard controls on demand. Record field identities and meaningful labels and compare a current read to the initial snapshot or a selected named, timestamped checkpoint. Keep a logical value for each radio group and preserve selection state for checkboxes and dropdowns.
- **Acceptance.** Text and number inputs, text areas, dropdowns, checkboxes and radio groups are covered. Differences show previous and current values, changed-field counts and populated, modified or cleared states. Users can navigate to available changed fields, create and delete checkpoints, and reset the form session. Removed or ambiguous fields are reported without pairing them to unrelated controls. Tab isolation, reloads, unrelated navigation and form replacement cannot cause cross-form comparisons. Excluded controls and files are omitted, and submission behaves as it does with the extension disabled.

### Phase 6 — Scroll Map

- Render a schematic from heading, paragraph and form-field geometry in the main document. Track viewport coverage while the map is active, schedule throttled scroll updates and coalesce layout refreshes. Convert map clicks to main-document scroll positions.
- **Acceptance.** Users can show and hide the map and click to navigate. The viewport marker, overall progress and viewed and unviewed portions update correctly as the page scrolls and its layout changes. A short page, resize and content insertion are handled gracefully. Map observers and scroll listeners are detached when the map stops tracking the document.

### Phase 7 — Integration, security, performance and compatibility

- Run the full regression checklist. Audit permissions, capture exclusions, safe rendering, storage lifetimes, data clearing, event cleanup, and unsupported pages. Finish README guidance and record test evidence.
- **Acceptance.** All five sections and three context actions work on supported pages. Tests cover tab and document isolation, worker restart, browser restart, data clearing, read-only behavior and normal submission. Processing makes no external network requests. Scroll updates avoid repeated full-page scans. Remaining compatibility gaps and untested scenarios are recorded with their impact.

## Testing approach

- Build one local HTML fixture with fictional customer data, currency and formatted numbers, empty and prepopulated controls, duplicate labels, ambiguous names, identifiable and user-excluded controls, and several scrollable sections. Include a harmless local form submission and a way to add or remove fixture content for layout and stale-field checks.
- Check pure parsing, calculation, matching, invalidation, comparison and scroll math independently where practical with available dependency-free tools and fictional inputs. Start with direct assertions and add a dedicated test file only if repeatability warrants it.
- Run manual Chrome tests by loading the folder unpacked and enabling file URL access for the extension when testing the local fixture. Run each phase's acceptance checks plus regressions in previously implemented phases. Use two tabs, same-tab navigation or reload, and a content replacement that keeps the same URL. Exercise context menus with both page text and form controls, and compare fixture submission with Form Helper enabled and disabled.
- Record automated checks, manual browser checks and untested scenarios separately in PROGRESS.md. Record the Chrome version for browser checks and the exact control or navigation case when behavior varies.

## Technical limitations and requirements to validate

| Area | Constraint or open decision |
| --- | --- |
| Context-menu selection and privacy | Selection text by itself cannot identify an excluded field. A fresh on-demand script may lack the originating element or selection when invoked from the menu. Validate the actual Chrome gesture early and fail closed when provenance is unclear. Best-effort exclusion cannot identify all credentials rendered as ordinary text. |
| Access and page coverage | The side panel can stay open during tab switches even when the new tab has no capture grant. Restricted Chrome pages, file URLs without user permission and inaccessible frames must be handled gracefully. Verify selection behavior for supported input types, since native selection differs across controls. |
| Document and form identity | A URL alone cannot identify a document or a form. The requirements leave multi-form targeting and same-document navigation open. Use an explicit, unambiguous form target when several are available. Revalidate identity after reload, navigation or form replacement and reject ambiguous matches. |
| Temporary versus saved data | The requirements leave the scope of the checklist and the persistence of later edits to saved profiles implicit. This plan uses a page-scoped checklist, a browser-session calculator and working profile set shared across tabs, and explicit saving of profile edits. |
| Numeric conventions | Commas and periods can mean grouping or decimals across locales. Percentage also has multiple meanings. Use clearly labeled operands and documented supported formats, reject ambiguous inputs, and document normal JavaScript floating-point rounding where relevant. |
| Scroll coverage | Track main-document areas visible while tracking is active. Layout changes can shift previously viewed positions and the requirements give no remapping rule. Validate a simple coverage policy for major layout changes and document its behavior. Nested scrollers are outside initial scope. |

## Enhancement phases

Follow [ENHANCEMENTS.md](ENHANCEMENTS.md) alongside the original requirements. Implement each phase when requested and reuse the existing panel, feature modules, storage and local test fixture.

### Phase 8 — Visual Redesign and Themes

Implementation is recorded in [PROGRESS.md](PROGRESS.md#phase-8-acceptance). The [native Chrome checks](README.md#phase-8-panel-and-theme-checks) are pending.

- Update `sidepanel.html` and `sidepanel.css` with the specified indigo and slate palettes, a compact header with an inline Form Helper icon, connection status and theme selector, and room for the Phase 9 close button. Keep the header and five-feature navigation visible while the content scrolls. Give each navigation button an inline SVG icon, an accessible name, a tooltip and a visible active and keyboard focus state.
- Restyle existing controls and feature content, including the calculator result and operands, active profile and fields, verification statuses and values, form differences and checkpoints, and the Scroll Map and legend. Preserve existing control IDs and event hooks. Let long labels and values wrap, and stack comparisons when the panel is too narrow for two columns. Keep connection details, empty states and error messages readable. Put the existing privacy controls in a native disclosure that starts collapsed.
- Add light, dark and system modes in `sidepanel.js` and `sidepanel.css` using shared CSS variables and the matching `color-scheme` for native controls. Add a validated theme preference through `storage.js` and the existing `background.js` settings flow. Default to system for a missing or invalid preference, apply changes immediately, and follow OS theme changes in system mode.
- **Acceptance.** Themes are readable immediately and after reopening and restarting Chrome. Keyboard users can reach all five features and the privacy controls. Active, success, warning and error states remain understandable without color alone. At narrow and wide widths, the header and navigation stay visible, long content remains usable, and existing actions still work.

### Phase 9 — Side Panel Behaviour and State Preservation

Implementation is recorded in [PROGRESS.md](PROGRESS.md#phase-9-acceptance). The [native Chrome checks](README.md#phase-9-close-and-reopen-checks) are pending.

- Add the close button in `sidepanel.html`, style it in `sidepanel.css` and wire it in `sidepanel.js`. Feature-detect `chrome.sidePanel.close` and invoke it from the button click for the current window’s default panel. Verify the context on supported Chrome versions, including with a second window open. When the method is absent, omit the custom button. If the call fails, keep the panel usable and direct the user to Chrome’s native close control. Retain the existing toolbar reopen behavior and all three context menus.
- Store the last selected feature and calculator operation as validated, browser-session UI choices using `storage.js` and the existing serialized worker message flow in `background.js`. Proposed defaults are Calculator and Sum, with the last selection shared across tabs and windows for the browser session. Restore both through the existing navigation and result-rendering paths in `sidepanel.js` and `features/calculator.js`. Restore the selected section after the active tab and feature controllers are ready, and persist explicit choices when made so closing the panel can safely tear down the UI.
- Rehydrate calculator values, working references and active profile, verification checklists, and form snapshots and checkpoints through their current reads and validation. Keep Scroll Map coverage in the connected document and reuse it when the map is shown again and its geometry still matches. Preserve the existing port and observer cleanup when the panel closes or tracking stops. Change `features/scroll-map.js` only if lifecycle checks expose a regression.
- **Acceptance.** The custom close button releases native panel space when supported, and the toolbar reopens the panel on user action. Native close and programmatic close both preserve the applicable state. Tab switching, document reload and **Clear stored data** continue to invalidate the appropriate records. Repeated close and reopen cycles leave only one active map connection when tracking is enabled.

### Phase 10 — Integration and Regression Testing

The integration review and available automated checks are complete. Native Chrome acceptance and enhanced release sign-off remain pending. See [PROGRESS.md](PROGRESS.md#phase-10-integration-review) and the [manual acceptance checklist](README.md#final-manual-acceptance-checklist).

- Reuse `test-page.html` and the [original Chrome acceptance checklist](README.md#final-manual-acceptance-checklist). Run the five module checks and all three context actions with fictional data. Verify sensitive and custom exclusions, read-only behavior and equivalent native form submission with the extension enabled and disabled.
- Test theme retention and live OS theme changes, keyboard navigation and focus, layouts at narrow and wide panel widths, the pinned header and navigation, and collapsed privacy settings. Exercise close and reopen with and without the close API, two windows, two tabs, reload and same-URL form replacement, worker suspension, full Chrome restart and data clearing. Start with profiles and exclusions stored by the stable version and verify explicit saves and temporary edits retain their original lifetimes.
- Audit the manifest and extension resources for unchanged permissions, no external requests and no new dependencies. Update `README.md` with usage, compatibility and test steps, and record results in `PLAN.md` and `PROGRESS.md`. Record automated checks and native Chrome results separately, including the Chrome version and any remaining gaps. Mark the enhanced release complete only after required acceptance checks pass.

### Compatibility and regression risks

| Area | Plan |
| --- | --- |
| Chrome API support | The manifest currently supports Chrome 116 and declares one default panel. Native availability of the close API can vary by version. Verify method availability, window targeting, failure handling and released screen space in Chrome. Keep the existing minimum version and native close control. |
| Storage compatibility and clearing | Add independent keys for the theme in local storage and the two UI choices in session storage. Existing saved profile, exclusion and feature record formats require no migration. Reuse trusted local access and the clear-data flow. Apply defaults in open panels after clearing and prevent startup or reset from writing stale choices back. Keep each preference write independent across panels. |
| Panel structure and refresh | The panel and feature modules query existing IDs, and navigation controls form discovery and map tracking. Keep those bindings, preserve hidden sections, and check that restored navigation does not start work for an inactive section or an obsolete tab. Theme changes should leave in-progress edits and focus intact. |
| Scroll Map reflow and cleanup | Closing or reopening the panel can resize the webpage and change the map’s layout signature. Coverage can reset on reflow under its existing rules. Check same-layout restoration, reflow resets, tab isolation and cleanup of ports, observers and pending updates. |
| Capture and isolation | Reopening the panel does not provide a new page connection. Check that toolbar grants, connection status, context-menu source checks, sensitive-field exclusions and tab/document/form validation still govern page access. |

The likely application edits are limited to the three panel files, `storage.js`, `background.js` and `features/calculator.js`. Use existing rendering hooks in the other modules. Reuse the manifest, content script and fixture as-is unless testing identifies a specific regression or fixture gap.

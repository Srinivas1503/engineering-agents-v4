# Form Helper implementation plan

[REQUIREMENTS.md](REQUIREMENTS.md) defines the baseline. Form Helper v1.4.3 is released with the increased Gemini request timeout. The [v1.4.2 release record](PROGRESS.md#version-142-release) documents the completed AI usability and reliability phases. See the [v1.4.3 release record](PROGRESS.md#version-143-release). Original workflows remain local, and only explicitly authorized Gemini requests send reviewed sanitized metadata. The earlier sections preserve the original plans, including the [v1.4.0 AI plan](#v140-implementation-plan), the [v1.2.0 plan](#v120-implementation-plan) for Phases 11–19 and the v1.3.0 enhancements.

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

## v1.2.0 implementation plan

[ENHANCEMENTS_V2.md](ENHANCEMENTS_V2.md) governs Phases 11–19. Each phase is a separate implementation and regression checkpoint. The Phase 11–18 acceptance checks feed Phase 19. The stable starting point is [v1.1.0](PROGRESS.md#version-110-release).

### Requirements precedence

| Earlier requirement | v1.2.0 decision |
| --- | --- |
| REQUIREMENTS.md and ENHANCEMENTS.md specify five features and retain Scroll Map UI, behavior, state and tests. | Phase 11 removes Scroll Map and updates current user guidance and tests to four modules. The earlier specifications and release history stay as written. |
| REQUIREMENTS.md rules out persistent field mappings and reusable verification templates. ENHANCEMENTS.md excludes new verification capabilities. | Phase 15 permits confirmed, explicitly saved field associations for a specific site and form, plus on-demand discovery, bulk verification and an overview. Templates contain associations only. Inferred pairings require confirmation even when one candidate is found, including when a highlight provides the only mapping hint. Comparison uses reference strings and remains on demand. |
| ENHANCEMENTS.md excludes injected overlays and preserves the native side panel. | Phases 12, 17 and 18 allow temporary page selection indicators, the contextual toolbar and field highlighting. Phase 16 adds an extension-owned comparison tab alongside the native panel. Broader overlays, floating windows and continuous verification remain out of scope. |
| The original workflow starts with native highlighting and context menus. The stable Calculator parses a single selection as one operand. | Keep all three menu actions and manual workflows. Phase 12 adds explicit click and rectangle selection. Phase 13 adds multi-number extraction through that new entry point and guards against combining explicitly different currencies across entry points. |
| The stable product shares calculator entries and the active profile, and keeps checklists and form sessions per tab and document. | Phase 18 resets the shared calculator and the invoking document’s record data. Require explicit profile confirmation for the next verification in that tab so other tabs keep their active workflow. |

### Reuse and shared responsibilities

| Existing code | Planned reuse |
| --- | --- |
| `background.js` | Use the serialized worker queue for short state changes, existing page connection and tab lifecycle handlers, bounded message replies and document-targeted `sendToPage`. Reuse the feature dispatch behind the native menus. Add narrow sender checks for capture completions and the detailed view, separate from the existing side-panel sender check. |
| `content.js` | Reuse `isExcludedField`, `fieldLabels`, `fieldIdentifiers`, `fieldSources`, `readFormValue` and the document-local `elementId` and `formId`. Share checking and reading primitives with the native-selection path while keeping that path’s trusted context-menu gesture and Chrome selection corroboration. Factor the existing `go-to-form-field` lookup for Phase 18. |
| `storage.js` | Extend validated reads and reset paths for additive records and fields. Retain `page:<tabId>` and `form:<tabId>` document checks, trusted local storage, and the distinction between timeout and confirmed disconnection. |
| `features/calculator.js`, `features/references.js`, `features/verification.js` | Reuse `parseNumber` and `calculate`, profile CRUD and draft assignment, `referenceCandidates` and `compareReference`, and existing status rendering and reference invalidation. Keep feature policy in the feature modules. |
| `features/form-differences.js`, `sidepanel.html`, `sidepanel.css`, `sidepanel.js` | Reuse snapshot and checkpoint operations, `compareForms`, value formatting, panel context and refresh hooks, accessible controls, connection feedback and the Light, Dark and System theme tokens. |
| `manifest.json`, `test-page.html` | Keep the current Chrome 116 baseline and the five permissions. Reuse fictional standard controls, multiple forms, duplicate labels, form and field replacement, sensitive controls and local GET submission in the fixture. |

The shared selection engine belongs in the connected main document alongside the existing DOM readers. It owns gesture lifecycle, targeting, visible content extraction, source eligibility and teardown. It returns a bounded, ordered list of text or control candidates with the minimum source metadata the requester needs. Mapping mode returns field identity and label metadata without reading values. Calculator tokenization, reference candidate choice and overwrite confirmation, and verification mapping and comparison stay in their feature modules.

The worker owns request authorization and result routing. Bind a one-use selection request to the invoking window, tab, document, feature and target where applicable. Allow a single pending selection across the extension, and promptly release it when its owner changes context or cancels. Keep short-lived request metadata in session storage where needed for worker wake-up. Keep listeners and overlay state in the content script, with a bounded expiry and an owner disconnect path. Complete requests through the queue without holding it open while the user selects. Discard late results after tab or feature changes, navigation, panel closure, exclusion changes or a reset. Recheck actual sender, main frame, document, request ID, shape and size before accepting a result.

### Storage, privacy and lifecycle

| Data | Scope and compatibility |
| --- | --- |
| Calculator entries and UI choices | Preserve the session-wide list, record IDs, order and chosen operation. Interpret an older entry without a checkbox flag as selected and without currency metadata as unspecified. Preserve existing feature choices, with Calculator as the fallback for a legacy Scroll Map choice. |
| Reference profiles and drafts | Keep existing profile and field shapes, IDs and string values. Personal templates populate fields at creation. Working copies remain in session storage; explicit saves retain their current local lifetime. Scope capture candidates and overwrite confirmation to the originating target and document. |
| Verification | Keep legacy checklist entries and options readable. Keep unsaved mappings and per-field outcomes temporary and bound to tab, document and form. Use separate validated data for per-field outcomes so a bulk run can cover the 100 eligible fields supported by the form reader without evicting the existing 50-entry highlight checklist. |
| Saved mappings and preferences | Use trusted `chrome.storage.local` for explicitly saved mappings and the toolbar preference. Store only bounded form and field descriptors needed for matching, and canonical reference field names or keys. Keep captured values, profile IDs and customer names out of mapping templates. Include the new local keys in **Clear stored data**. |
| Form snapshots and detailed comparisons | Preserve snapshot and checkpoint schemas. Reuse the selected baseline and captured current snapshot in session storage. Tie the detailed view to an opaque, revocable identifier for that comparison, bound to its source tab, document and form. |

- Apply current built-in and custom exclusions before reading values in every path, including click, rectangle, bulk reads, native menus, quick actions and snapshots. Check related labels and masked ancestors and reject unclear provenance, unavailable rules, unsupported controls and extension-owned DOM. Revalidate eligible sources before delayed actions. Exclusion changes invalidate pending captures and access to affected page data. Keep the existing exact, case-sensitive custom ID and name matching.
- Inspect the existing sensitive keyword rule for `pin` before adding postal aliases. Preserve secret PIN, OTP and payment exclusions while allowing fields with clear postal context. Treat ambiguous PIN metadata as excluded. Evaluate any newly supported types against the same rules and readers.
- Keep personal information inside temporary or explicitly saved extension-owned records as specified. Render values as text and use trusted extension messaging and storage. Keep page overlays limited to controls and geometry. Do not put form data in URLs, logs or host-page DOM, read file contents, add network requests, or register submission handlers.
- Preserve lifecycle handling across worker suspension, panel reopening, browser restart and extension update. A temporarily unresponsive document should remain retryable. Confirmed navigation, tab removal or replacement, form replacement and explicit reset invalidate the applicable data. Ensure old capture replies and open detail views cannot write or display cleared state.

### Phase 11 — Remove Scroll Map

Implemented. See [Phase 11 acceptance](PROGRESS.md#phase-11-acceptance) for the checks run and remaining native Chrome checks.

- Remove the panel button, section and map-only CSS, including the unused theme tokens. Adjust the navigation grid to four items and remove `setupScrollMap` and its refresh hooks, `features/scroll-map.js`, the worker’s `scroll-map-target` route and content port, geometry, coverage, observers and teardown used only by the map. Keep the document connection, exclusions, form navigation and shared styles.
- Remove the legacy section choice from the storage allowlist and use the existing Calculator fallback when reading it. Map coverage lives in the document’s memory, so there is no persistent coverage to migrate. Remove map-only tests, fixture content and current README instructions. Keep the fixture’s form and field replacement controls and local submission.
- **Acceptance and checks.** Seed a legacy `panelSection` value and reopen on Calculator, then confirm a valid section still restores. Search runtime files for map references and dead bindings. In Chrome, exercise the four panel sections at narrow and wide widths, all three menus, form navigation, themes and native close/reopen.

### Phase 12 — Shared Selection Engine

Implemented with a transient panel-to-worker-to-document port and a console-driven fixture check. No capture results or active requests are stored. A disconnected owner or document cancels the request. Feature buttons and mapping-specific metadata belong to their later phases. See [Phase 12 acceptance](PROGRESS.md#phase-12-acceptance).

- Start selection only on explicit user request. Use a crosshair and hover outline, then a visible rectangle after a small drag threshold. Handle trusted primary pointer gestures while active. Keep activation suppression scoped to the gesture, including its trailing click or label activation, and clean up pointer and key handlers, overlays and timers on capture, Escape, cancellation, context switch or page exit. Use an in-scope temporary test trigger if needed to verify the engine before Phase 13 adds the first production capture button.
- Use hit testing for clicks and geometry for rectangle candidates. Read live standard control values and eligible visible text only within the selection. Walk text and controls once on completion, use visible text rectangles for partial intersections, and avoid repeated extraction from nested DOM nodes. Keep legitimate repeated values at distinct sources and preserve document order where practical. Bound work and output on large selections, report when limits are reached, and avoid scans while the pointer moves.
- **Acceptance and checks.** Click a nested label or paragraph and drag across repeated prices, hidden text and live-edited inputs. Check click versus drag, repeat ordering, no duplicates from ancestors, Escape, a second active request, tab or panel switch and navigation during drag. Try a link, button, label and checkbox while selecting, then confirm ordinary interaction and native submission resume immediately. Use mocked bounds and exclusions for repeatable checks, and exercise real pointer behavior in Chrome.

### Phase 13 — Calculator Improvements

Implemented. See [Phase 13 acceptance](PROGRESS.md#phase-13-acceptance) for the implementation and automated results, and the [release record](PROGRESS.md#version-120-release) for native acceptance.

- Add **Select Numbers** and route click and rectangle candidates into the existing session list. Validate numeric tokens with `parseNumber` and keep one serialized batch update subject to the existing 100-entry limit. Use nearby identifiers and field types to skip clearly recognizable phones, dates and identifiers as complete tokens, and provide manual entry for ambiguous values. Preserve capture order and repeated operands from distinct elements.
- Add an inclusion checkbox to each entry. Pass included operands in list order to `calculate`, and retain add, edit, remove, clear, copy and all seven operations. Preserve currency markers on newly parsed values from any entry path. Show a clear error for a selection with conflicting explicit markers and let the user deselect entries to resolve it. Treat legacy amounts and undecorated numbers as unspecified, and refresh the marker when editing.
- **Acceptance and checks.** Capture several prices and a number input, deselect one and verify ordered division and unit price. Exercise manual entry, the one-number menu flow, edit and removal, list limits, blank or invalid selection, phone and date samples, explicit mixed currency, zero divisors and real clipboard paste. Seed legacy entries and check selection and ordering across tabs and panel reopen.

### Phase 14 — Reference Profile Improvements

Implemented. Direct capture previews stay on the initiating port and apply through the existing reference update and invalidation path. See [Phase 14 acceptance](PROGRESS.md#phase-14-acceptance).

- Extend profile creation with **Personal Profile** and **Blank Profile**. Seed the 13 fields listed in ENHANCEMENTS_V2.md §7.1 with unique IDs and empty strings. Keep all fields optional, editable and removable, and keep custom fields and existing profiles on their current schema. Preserve leading zeros and existing name and value validation. Leave each name field independent.
- Add a capture button beside each field and bind it to the active profile and field ID. Offer a candidate picker for a multi-value region. Preview the proposed value and require explicit confirmation to replace a nonempty value. Discard the preview if the profile, target field, existing value, document or exclusions change before commit. Reuse field validation, working-copy saves and cross-tab invalidation for affected verification results.
- **Acceptance and checks.** Create both profile types and compare the Personal fields to the specification. Capture one value and choose from multiple values, reject and confirm an overwrite, switch profiles during capture, and test target deletion before confirmation. Check that `0042` remains a string, existing saved profiles reopen, temporary edits clear after restart, and affected verification entries are invalidated.

### Phase 15 — Verification Mapping and Bulk Verification

Phase 15 is implemented. Temporary confirmations and point-in-time results use document-local control identities for one working form per tab. Reusable mappings are explicitly saved for a unique page and form context and validated on reuse. See [Phase 15 bulk verification and overview](PROGRESS.md#phase-15-bulk-verification-and-overview) for the implementation and automated results.

- Discover eligible fields and current values from one explicitly chosen form on demand. Reuse label and standard control readers and use bounded ARIA, name, ID and semantic attributes as hints. Add a small alias table for the specified names, phone, postal code and state. Show suggestions separately from confirmed mappings, even for a single unambiguous suggestion. Allow confirm, edit, reject, remove and manual mapping with the Phase 12 field picker. Keep full, first and last names distinct. Allow multiple webpage fields to map to one reference field. Never use matching values as evidence for a mapping.
- Save only confirmed associations on explicit request. Use an origin and a stable, sufficiently specific form context built from structural attributes. Avoid raw URL queries, fragments and customer record identifiers. Document-local IDs stay in session records. Reloaded pages resolve saved descriptors to unique fields in a unique form, then resolve reference keys against the active profile. Missing fields, duplicate identifiers, incompatible control types and ambiguous forms or reference keys remain unresolved. Offer deletion and skip saving when a safe, reusable form context is unavailable.
- Use **Verify All** and per-field recheck to read latest values for confirmed mappings. Reuse exact and optional case/whitespace comparison with deterministic explanations and expected and actual values. Keep text and number input values as strings, including leading zeros. For standard choice controls, define a deterministic string representation using the actual selected values or checked state. Keep unsupported or ambiguous representations unverified. Treat absent, ambiguous, unreadable and empty reference or page values as **Not verified**. Keep highlight verification and manual field choice. Present an inferred reference field as a suggestion and require confirmation before comparing. Apply the same empty-reference safeguard. Track the source and reference used for each outcome so mapping edits and relevant reference changes invalidate only applicable results. Record results as snapshots of the explicit verification.
- Show active profile, supported detected count, confirmed resolved mapped and unmapped totals, and matched, mismatched and not-verified counts. Base coverage on the current detected set and surface missing or skipped fields separately. Count never-checked and invalidated fields as not verified. Provide All, Mapped, Unmapped and Mismatched filters. Refresh revalidates the form without silently carrying success to changed or replaced fields. Document the coverage boundary for unsupported or oversized data.
- **Acceptance and checks.** Test the specified aliases, duplicate labels and names, empty values, missing fields, same-URL form replacement and multiple page fields mapped to one reference. Confirm suggestions before bulk and highlight verification, edit the form before the bulk run, and verify it reads current values, including the supported choice controls. Check counts and filters with only part of a form mapped and with more than 50 detected fields. Save, restart and reuse with a different profile, reject unrelated or ambiguous forms, delete a template, and inspect stored templates for absence of captured values.

### Phase 16 — Detailed Form Differences Page

Implemented with a dedicated extension tab and session-only links to the selected form comparison. See [Phase 16 acceptance](PROGRESS.md#phase-16-acceptance).

- Add **Open Detailed Comparison** to the existing panel flow. Open a small extension-owned page in a new tab for the current comparison, with the initial snapshot or named checkpoint, its timestamp where available, and the existing previous/current data. Share `compareForms` and formatting, adding unchanged paired rows for the **All comparable fields** filter and keeping unpaired fields separately reported. Use readable previous and current columns, labeled change states, summary counts and existing theme tokens. Wrap long values and keep the layout readable at narrow widths.
- Reuse the stored snapshots through an opaque comparison identifier, with a narrow worker read route for the detail page and validation of the opening/detail tab and source context. Invalidate or clear the view on a new comparison replacing it, the source checkpoint being deleted, form replacement, reset, exclusion changes or source navigation/close. Expired links show an unavailable state without stale values. A detail tab does not gain host access.
- **Acceptance and checks.** Compare both the initial snapshot and a checkpoint with populated, modified, cleared, unchanged and unpaired rows. Verify filter totals, long values, theme changes and literal rendering of markup-like values. Inspect the URL and storage, then test mismatched source tabs, snapshot reset, deleted checkpoint, reload and opened detail tabs after a source context changes.

### Phase 17 — Quick Actions Toolbar

Implemented for explicitly connected documents, with a device-local preference and the original right-click fallback. See [Phase 17 acceptance](PROGRESS.md#phase-17-acceptance).

- Enable the toolbar only on explicitly connected pages, with a user preference to disable it. Reuse the existing highlight readers and feature actions for **Add to Calculator**, **Save as Reference**, **Verify Against Reference** and **Copy**. Anchor a small, isolated container near the text or control and clamp it to the viewport. Render accessible icon buttons only. Keep selection provenance in the content script so pointer and keyboard activation can revalidate the original range or field and current exclusions without putting values in the toolbar.
- Dismiss on cleared selection, Escape, completed action, disconnect or context change. Suppress during any active click or rectangle selection. Use scoped listeners and remove the toolbar when disabled. Try native clipboard writing on direct activation and show clear failure or direct the user to the existing browser copy command if Chrome blocks it. Keep the original right-click feature actions.
- **Acceptance and checks.** Compare a connected and unconnected fixture, test enable/disable, positioning near viewport edges, field and text highlighting, selection preservation through keyboard and pointer clicks, paste after Copy, and cleanup on selection loss, Escape and navigation. Try stale or programmatic events and sensitive or excluded controls. Verify host styles cannot obscure controls and inspect the host DOM for absence of profile, selected-value and comparison data from the extension.

### Phase 18 — Locate Field and New Record

Implemented for mapped verification, both Form Differences views, and the connected tab’s record. See [Phase 18 acceptance](PROGRESS.md#phase-18-acceptance).

- Reuse the form-differences navigation lookup for **Locate Field** on mapped verification results and the existing panel comparison. Support the detailed page by validating its source binding and bringing that tab into view on explicit action when Chrome allows it. Check the current source tab, document, form, target identity, visibility and exclusions. Scroll and briefly draw a removable boundary without focusing or activating the field or reading its value. Report a missing, replaced or ambiguous field safely.
- Add a confirmed **New Record** action bound to the invoking tab and document. Explain that calculator entries are shared and clear them through the existing list path. Clear that document’s checklist and mapped outcomes, snapshots, checkpoints, detailed comparisons, pending capture drafts and active selection. Preserve other tabs’ records, existing profile lifetimes, saved mappings, theme, privacy and user settings. Keep the shared active profile choice and require explicit confirmation of the profile before the next verification in this tab, including highlight, quick-action and bulk entry points. Keep the pending confirmation through reload or reconnect until the user confirms, while continuing to scope captured data to its source document. Treat the current record’s confirmation as stale if the active profile changes, and preserve the gate through panel or worker reopening. Reject late requests from the previous record.
- **Acceptance and checks.** Locate a mapped or changed field from supported views and confirm no focus, value or submission change. Replace or hide the field and verify a clear unavailable state. With two tabs or windows holding different records, cancel New Record once and confirm it once. Check shared calculator clearing, isolation of the second tab’s checklist and form records, detail view expiry, profile confirmation, retention of saves and settings, and late capture rejection after reset.

### Phase 19 — Integration and Regression Testing

Functional review and mocked regressions are recorded in [Phase 19 integration review](PROGRESS.md#phase-19-integration-review). The release approver reported that required native Chrome acceptance passed. [Release record](PROGRESS.md#version-120-release)

- Extend `test-page.html` with focused fictional cases as needed, including nested and repeated values, hidden and masked text, live values different from attributes, mixed currencies, date and phone text, postal versus secret PIN, and missing or ambiguous mappings. Reuse the fixture’s second form, replacement controls and native local submission. Update README with current four-module usage, limitations, data lifetimes and the native Chrome checklist.
- Run dependency-free assertions where practical for capture eligibility and geometry, parsing and operand order, mappings and coverage, comparison rows, storage validation, stale request rejection and reset scope. Use mocked Chrome and DOM APIs for state and sender validation. Audit manifest resources and permissions, trusted storage, safe rendering, read-only behavior, and the removal of Scroll Map runtime and test references.
- Run the phase checks in unpacked Chrome with the local fixture and file URL permission. Cover all four modules and all three native menu actions, clipboard, pointer and keyboard interaction, profile and mapping persistence, native theme and close/reopen behavior, two windows, same-URL replacements, restricted pages, worker suspension and full browser restart. Compare native fixture submission with the extension enabled and disabled. Test a v1.1.0 data set and full data clearing.
- **Acceptance.** Complete the v1.2.0 checklist and record each actual automated and manual result, Chrome version, URL scheme and remaining limitations in PROGRESS.md. Keep release sign-off and the v1.2.0 version bump pending until required native Chrome acceptance passes.

### Limits to verify in Chrome

| Area | Limit or likely regression |
| --- | --- |
| Page access and gestures | The baseline is an explicitly connected main document. Restricted Chrome pages, unauthorized file URLs, iframes and unsupported custom or shadow DOM controls can prevent capture. Native range APIs vary by input type. Click and rectangle selection can read current eligible control values without native text-selection offsets. Chrome testing is needed for pointer suppression, label activation, keyboard cancellation and clipboard access. |
| Visibility and privacy | Clipping, overlays and transformed layouts can make geometric selection approximate. Bounded extraction may leave out offscreen or oversized material. Sensitive-field detection depends on provenance and metadata. Sensitive data rendered as ordinary text may be indistinguishable from other visible text. |
| Identity and coverage | Document-local IDs change after reload or replacement. Cross-visit reuse depends on stable, unique form and field descriptors. Forms with little metadata may need manual mapping again. Legacy calculator entries lack a recoverable currency marker. |
| Lifecycle and access | Verify close API availability, owner teardown, detail-tab expiry and source navigation with real Chrome. Extension reloads or upgrades may require reconnecting an already open page so the current content script is used. Browser and worker restarts have different storage lifetimes. Manual Chrome checks are required to establish these behaviors. |

### v1.2.0 release gate

**Complete on 2026-12-11.** The release approver reported that the required native Chrome acceptance tests passed. The manifest now declares v1.2.0. The [release record](PROGRESS.md#version-120-release) separates that report from the final automated results. The [readiness matrix](PROGRESS.md#v120-final-release-readiness-review) preserves the evidence and outstanding checks as recorded before approval.

For future changes, rerun the affected cases in the [native Chrome checklist](README.md#final-manual-acceptance-checklist) and the automated regression checks. Record the browser version, URL scheme and observed results of each new run.

## v1.3.0 implementation plan

[ENHANCEMENTS_V3.md](ENHANCEMENTS_V3.md) defines Phases 20–24. Move the Quick Actions setting into the header, smooth shared hover feedback, and show active reference capture. Extend Differences to compare saved checkpoints and download an explicitly reviewed pre-submission copy. Follow implementation with regression and security review. Native Chrome acceptance gates the version bump.

## v1.4.0 implementation plan

All three phases are complete. The release approver confirmed that the mandatory manual acceptance checks passed, and the manifest now declares v1.4.0. [ENHANCEMENTS_V4.md](ENHANCEMENTS_V4.md) permits the explicitly reviewed Gemini metadata request. Existing local workflows, storage lifetimes, exclusions, read-only behavior and the Chrome 116 baseline carry forward. The following phase plans preserve the implementation scope and acceptance criteria.

### AI-01 — Canonical reference schema, templates and rounded selection boxes

Implemented and accepted. [Implementation and mocked regression results](PROGRESS.md#ai-01-implementation-and-checks).

- Add a small shared `features/reference-schema.js` for the 15 immutable built-in definitions in §4 of ENHANCEMENTS_V4.md. Include keys, labels, semantic types, aliases and optional descriptions. Keep the current 13-field Personal Profile and its order as defaults. Alternate Phone and District start disabled. Keep Blank Profile empty.
- Extend `features/references.js`, `storage.js`, `background.js` and the existing side panel files. Add compact **Manage Templates** controls for editing/resetting Personal, creating/deleting named templates, enabling fields, reordering, renaming and editing aliases/descriptions, and adding/removing custom fields. Validate and bound template counts, fields and text in trusted local storage. Copy definitions on profile creation, generate independent field IDs, and initialize every value to an empty string. Template edits or deletion leave prior profiles intact. Preserve working copies and explicit saves.
- Keep three identities separate: the existing profile field ID for local associations, the canonical or custom key for portable identity, and the editable display label. Normalize custom keys once at creation, namespace them away from built-ins, resolve collisions explicitly or with a stable suffix, and preserve keys on rename. Scope custom cross-profile reuse to copies of the same template field lineage. For legacy profiles, accept missing metadata and infer a built-in key only from unique, conservative evidence. Preserve the original field ID, label and value even when identity is ambiguous. Extend storage normalization to retain the optional metadata without rewriting stored legacy records on load.
- In `features/field-mapping.js` and `storage.js`, keep the current SHA-256 form context and source locator algorithms and existing legacy target hash lookup. Use a versioned canonical target identity for new eligible saves and retain legacy lookup for records without it. Preserve a unique original legacy label fingerprint locally when a legacy field is renamed where it can be established safely. Keep the legacy hash algorithm independent of new aliases. Resolve saved associations only against a unique current source and target in the same form context, and leave collisions, incomplete scans, missing targets and competing identities unresolved. Keep confirmed decisions tied to the same field ID across a safe rename, recheck saved locator uniqueness, and retain the existing verification invalidation and stale-review checks. Semantic equivalence never implies value equivalence.
- In `content.js`, apply a consistent 5–6 px radius to extension-owned hover/drag feedback and the temporary Locate Field marker. Leave rectangular hit tests, animations, reduced motion, colors, pointer handling and cleanup intact.
- **Acceptance and tests.** Use dependency-free assertions with v1.3.0 profile and saved-mapping fixtures. Check mixed old/new records, duplicate keys and aliases, template independence, renames, unique reuse and unresolved ambiguity, and string values such as `0042`. In unpacked Chrome, exercise template controls at narrow widths, explicit profile saves and restart, and shared click/drag/Locate Field behavior including Escape, reduced motion and ordinary page interaction after capture.

### AI-02 — Sanitized form structure, Gemini streaming and verification mapping

Implemented and accepted. [Implementation and mocked streaming results](PROGRESS.md#ai-02-implementation-and-checks). Both mapping workflows share the service. The final implementation uses Web Locks to prevent duplicate concurrent requests for the same context and a separate short settings lock to serialize credential changes with fetch dispatch.

- Add a dedicated structure-only message in `content.js` and a bounded, validated route in `background.js`. Reuse selected-form lookup, stable local source identities and eligibility checks. The existing `detect-fields` route reads live values and its locator includes raw identifiers and choice definitions. Keep both local. The new route must never invoke the live value reader or return option text/codes, selected state or raw locators as prompt metadata. Use recognized control semantics, allowlisted autocomplete tokens, required flags, order and simple grouping. Limit optional title, label and group text to narrowly scoped safe sources, with neutral omissions when provenance is unclear. Skip placeholders and surrounding text. Apply exclusions before collecting metadata and fail closed for ambiguous sensitive fields.
- Put all AI-specific request preparation, opaque-ID projection, prompt building, configuration validation, native fetch, SSE handling, validation and retries in new `ai-service.js`. Construct outbound objects field by field. Use request-local F/P IDs and keep translation to source and target IDs privately in the extension. Admit only approved bounded labels, aliases and descriptions, with conservative filtering for personal text, tokens and instruction-like content. Omit form/reference values, profile names, original identifiers, URLs, attributes, HTML, screenshots and other page data. Show the exact projected metadata in a trusted preview, with the Gemini disclosure and an explicit Send action. Freeze that scope for the request and its retries. Treat metadata as untrusted data in the prompt.
- Add the AI Response section to `sidepanel.js`, `sidepanel.html`, `sidepanel.css` and `storage.js` navigation choices. Show enable/disable, model, masked key entry/removal and availability. Keep the key only in trusted session storage and out of page/worker messages, logs, errors, URLs and copy output. In `manifest.json`, declare only the optional host grant `https://generativelanguage.googleapis.com/*`. Request it on an explicit gesture, handle denial/revocation and clear settings through the existing data reset. Use the fixed Gemini REST origin and a validated model path for `streamGenerateContent?alt=sse`, with `x-goog-api-key`. Configuration and navigation make no API calls.
- Run one active stream per panel in its trusted context. Use a request ID and a short local check bound to the owner, window, tab, document, record, selected form, eligible field identities, profile/template revision and exclusions. Recheck immediately before sending, before any retry and before accepting or confirming suggestions. Cancel on owner close, explicit cancel, permission/configuration changes or observed context changes, including tab switches, New Record, reset, profile or template edits. Reject stale replies on fresh identity checks, including replacement at the same URL. Deduplicate starts for the same context with a short worker claim if needed across panels, released on owner disconnect or expiry. Keep network waits and retry delays wholly outside the serialized worker queue. Switching panel sections keeps the same request.
- Parse SSE incrementally with streaming TextDecoder and complete event framing. Accumulate one candidate's answer parts, ignore thought parts, and require successful completion. Bound event, response and attempt sizes/time. Show task, model, status, attempt out of four, incremental unvalidated text and separate failed-attempt feedback. Use the accumulated text for final validation. Render safely as text and offer cancel, clear and copy of validated JSON, plus a readable suggestion list. Keep response state temporary and panel-scoped.
- Specify `{mappings:[{source,target,reason}],unresolved:[...]}` in the prompt with no provider schema settings. Validate with JSON.parse and explicit checks for exact keys, types, budgets, allowed IDs, unique source assignment, complete coverage and operation-specific cardinality. Permit all-unresolved output. Use one stream per attempt with at most three retries after the initial attempt. Retry invalid output with bounded validation codes and transient failures with bounded delays. Never echo raw invalid output or expand the reviewed payload. Stop on cancellation, permission denial, authentication failure or an unsupported model. Handle safety blocks, rate limits, timeout and truncation with controlled feedback.
- Integrate **AI Suggest Mappings** through `features/field-mapping.js`. Keep valid existing confirmations and saved or deterministic candidates first, and offer AI only for unresolved or ambiguous sources. Translate validated IDs back to local candidates, keep them separate from confirmed decisions, and reuse confirm/edit/reject/save and Verify All. Verify actual values with the current local comparator and retain the New Record profile gate.
- **Acceptance and tests.** Spy on value getters and outbound mock fetch bodies using fictional canaries in values, labels, choices, identifiers and custom schema text. Test that review/cancel/permission changes or navigation alone make no calls. Feed mocked SSE split across byte and event boundaries, including multiple events, candidate and thought parts, safety/error/truncation cases, invalid JSON and schema failures. Check attempt limits, cancellation during backoff, stale response rejection and an unrelated local operation completing while the stream is pending. In unpacked Chrome with mocked transport, test permission/UI lifecycle, two panels, same-URL replacements, native panel close and deterministic verification with AI disabled.

### AI-03 — Reference profile population and final integration

Implemented and accepted. [Implementation and mocked import results](PROGRESS.md#ai-03-implementation-and-checks).

- Add **Import from Form** through `features/reference-import.js`, shared profile helpers and the existing side panel UI for a connected form and either an existing profile or a new profile from a chosen template. Reuse the structure route, mapping identities, saved associations, deterministic suggestions and manual correction in `features/field-mapping.js`; use the same `ai-service.js` and AI Response tab when requested. Separate mapping eligibility from value eligibility so an empty target can be mapped for import while verification still requires an expected value.
- After association review, read only the selected eligible source values locally through `content.js` and the worker. Show source and target labels, mapping origin, local proposed value, checkbox and unresolved/conflict state. Preserve supported literal strings and leading zeros; use the existing supported choice representations through the reference validator. Leave empty or unsupported values unresolved and require explicit selection among competing sources for a target. Obtain explicit confirmation of overwrites. At apply time, revalidate document, record, form, exclusions, profile/template, source and target IDs, and re-read selected values. If relevant values or context changed, return for a fresh review. Commit the accepted set in one serialized working-profile update via `storage.js`, invalidating all affected verification results. Keep the saved profile copy untouched until explicitly saved. Leave webpage values and submission alone.
- **Acceptance and tests.** Use fictional mock and Chrome fixtures for new and existing profiles, empty targets, selected subsets, duplicate targets, changed or excluded sources, live value changes between review and apply, stale profiles, overwrite rejection, leading zeros and verification invalidation across tabs. Recheck Calculator, direct reference capture, Quick Actions, New Record, themes and panel state, saved mapping reuse, snapshots, checkpoint-to-checkpoint and detailed comparisons, and pre-submission copy preview/download and stale-copy rejection. Keep `features/form-differences.js` and `comparison.*` behavior intact. Check ordinary fixture submission and that network traffic is absent from all local paths.

### Limitations and release acceptance

- The final integration review passed **719 mocked and static checks**. The subsequent privacy and security audit passed **747 checks** (704 mocked service, worker, UI, compatibility, fixture and static checks plus 43 mocked content-script checks). The release approver confirmed completion of required manual acceptance on 2026-12-18. [Release record](PROGRESS.md#version-140-release).
- Forms remain limited to supported controls in an explicitly connected main document. Conservative filtering reduces available hints and some mappings will need manual review. Labels and custom metadata can still contain personal information, so the exact preview is required. AI suggestions may be wrong even when their JSON passes validation. A session-only key reduces persistence but is not equivalent to a server-side secret.
- The documented [native v1.4.0 release checks](README.md#v140-release-acceptance) remain available for future regression runs. Record mocked tests, native Chrome results (including Chrome version and fixture URL scheme) and any separately authorized live Gemini checks as distinct evidence in `PROGRESS.md`. No live Gemini test is recorded for this release. Model availability and provider behavior may vary.

## v1.4.1 Gemini API key validation fix

Follow the v1.4.1 requirements in [ENHANCEMENTS_V4.md](ENHANCEMENTS_V4.md). Share opaque key normalization across settings save/read and request dispatch, remove the password input length limit, and preserve trusted session storage, header authentication and credential-echo protection. Check fictional keys, terminal authentication failures, streaming, output retries and local workflow regressions with mocks. Keep the manifest at v1.4.0 pending native Chrome acceptance.

**Complete on 2026-12-18.** The release approver confirmed the required manual acceptance tests for the API key fix passed. The manifest declares v1.4.1. See the [patch release record](PROGRESS.md#version-141-release) for the confirmed acceptance, mocked results and credential audit.

## v1.4.2 Phase 01 — AI User Interface Feedback

Use the existing AI Response interface to show action-specific pressed, pending, success and failure states. Serialize settings operations within the panel, retain the storage lock, guard request and clipboard feedback by request identity, and cancel superseded feedback timers. Display streaming, validation and retry lifecycle updates from the shared AI service and route success messages to the originating feature. Reuse existing theme tokens, native disabled controls and live status regions. Run focused mocked regressions and manual Chrome checks with fictional data and mocked Gemini responses.

Implementation and focused mocked regressions were completed at this checkpoint. Native Chrome acceptance was subsequently approved for v1.4.2. See the [Phase 01 progress record](PROGRESS.md#v142-phase-01--ai-user-interface-feedback).

## v1.4.2 Phase 02 — Custom AI Schema Enforcement and Reliability

Define one reusable mapping response schema for the prompt and lightweight local structure checks. Normalize complete raw or fenced JSON, detect duplicate decoded property names by walking valid JSON tokens, and enforce allowed identifiers, coverage and operation-specific cardinality separately. Provide schema- and identifier-derived retry feedback, distinguish empty answers, token limits, invalid output and transport failures, and preserve cancellation, bounded backoff, metadata filtering and credential protection. Keep the existing generation configuration and run mocked service, integration and panel regressions.

Implementation and mocked regression checks were completed at this checkpoint. Native Chrome acceptance was subsequently approved for v1.4.2. See the [Phase 02 progress record](PROGRESS.md#v142-phase-02--custom-ai-schema-enforcement-and-reliability).

## v1.4.2 Phase 03 — Documentation, Integration and Release Preparation

Document the actual AI architecture, canonical profile and metadata structures, response schema, prompt, local validation, streaming and retry handling, privacy and limitations. Run the retained schema and feedback tests and focused local integration checks. Prepare the release summary and native Chrome acceptance checklist using fictional data and mocked Gemini responses.

Documentation and mocked integration regressions are complete. The release approver confirmed successful manual acceptance and explicitly approved release finalization on 2026-12-19. The manifest declares v1.4.2. See the [Phase 03 progress record](PROGRESS.md#v142-phase-03--documentation-integration-and-release-preparation) and [release record](PROGRESS.md#version-142-release).

# Form Helper — Functional and Workflow Enhancements

Target release: v1.2.0

## 1. Objective

Improve the usability and effectiveness of the existing stable Form Helper extension based on practical usage feedback.

Reduce unnecessary user interactions, simplify information capture, improve reference-based verification and provide a better form comparison experience.

Remove functionality that does not provide meaningful value.

The extension will contain four primary modules:

1. Calculator
2. References
3. Verification
4. Form Differences

## 2. Requirements Precedence

- REQUIREMENTS.md defines the original extension requirements.
- ENHANCEMENTS.md defines the previous UI and UX enhancements.
- This document defines the latest functional enhancements.
- Where requirements conflict, this document takes precedence.
- All original requirements not explicitly changed or removed remain applicable.
- AGENTS.md defines the development restrictions.

## 3. Development Constraints

- Keep all development within the current extension directory.
- Do not access or modify unrelated repository files.
- Do not execute Git commands.
- Use vanilla JavaScript, HTML, CSS and native Chrome APIs.
- Do not introduce dependencies, frameworks, build tools, external APIs or AI.
- Preserve existing functionality and stored data unless explicitly superseded.
- Preserve existing themes and native side panel behaviour.
- Prefer simple, targeted changes over large rewrites.
- Avoid unnecessary abstractions and speculative features.
- Keep all processing local.
- Never modify original form values or interfere with form submission.

## 4. Phase 11 — Remove Scroll Map

Completely remove the Scroll Map feature because it has not provided meaningful practical value.

Requirements:

- Remove Scroll Map navigation.
- Remove its user interface.
- Remove feature-specific modules and unused styles.
- Remove Scroll Map-specific event listeners, observers and background processing.
- Remove unused messages and session state associated exclusively with Scroll Map.
- Remove obsolete Scroll Map-specific tests.
- Update documentation to reflect four primary modules.
- Handle previously stored Scroll Map settings gracefully.
- If Scroll Map was the last selected feature, restore a valid default feature.
- Preserve shared utilities used by other modules.
- Preserve all remaining functionality.

Do not perform unrelated cleanup or refactoring.

## 5. Phase 12 — Shared Selection Engine

Objective: Reduce the need for highlighting text, right-clicking and selecting context menu actions.

Implement a common selection mechanism reusable by Calculator, References and Verification.

### 5.1. Selection Modes

Support:

- Individual element selection by clicking.
- Rectangular region selection by clicking and dragging.

Requirements:

- Activate selection mode only through explicit user interaction.
- Display a crosshair cursor during selection.
- Temporarily highlight the element under the cursor.
- Display a visible rectangular selection boundary while dragging.
- Distinguish clicks from drag selections using a small movement threshold.
- Allow cancelling selection with Escape.
- Exit selection mode after a successful capture.
- Clean up temporary indicators, styles and listeners.
- Cancel or clean up selection when navigating away or switching context.
- Prevent multiple concurrent selection sessions.

### 5.2. Content Extraction

- Read visible webpage text and supported form field values.
- Read the current value of form controls rather than relying only on HTML attributes.
- Capture content within the selected region.
- Avoid extracting parent and child content multiple times.
- Preserve legitimate repeated values from distinct elements.
- Preserve the visual or document order of captured content where practical.
- Exclude hidden elements and extension-owned interface elements.
- Apply existing sensitive field exclusions.
- Do not use screenshots or OCR.
- Do not read uploaded file contents.

### 5.3. Non-Interference

- Selection mode must not accidentally activate webpage buttons or links.
- Selecting a field must never modify its value.
- Do not attach submission handlers or intercept form submission events.
- Temporary pointer handling must be limited to the active selection interaction.
- Restore normal webpage interaction immediately after capture or cancellation.

### 5.4. Scope

Initially support ordinary webpages and standard HTML form elements in the main document.

Handle unsupported elements gracefully.

Retain existing manual entry and context menu functionality.

## 6. Phase 13 — Calculator Improvements

Objective: Capture multiple numbers using a single rectangular selection.

Requirements:

- Add a prominent Select Numbers or Capture button to the Calculator interface.
- Activate the shared selection engine when clicked.
- Support clicking an individual element or drawing a rectangular selection.
- Extract valid numeric values from selected webpage content.
- Support numeric values inside standard form fields.
- Add captured numbers to the existing calculator list.
- Display a checkbox beside each captured number.
- Allow selecting and deselecting individual numbers.
- Calculate using only selected numbers.
- Preserve existing edit, remove, clear and manual entry functionality.
- Preserve all existing calculator operations.
- Preserve operand order for operations where order matters.
- Avoid silently combining explicitly different currencies.
- Avoid treating clearly identifiable phone numbers, dates and identifiers as calculation operands automatically.
- Allow manual inclusion of values when their interpretation is uncertain.
- Handle empty selections and invalid values gracefully.

Do not introduce a new calculator engine if the existing engine can be reused.

Do not introduce automatic currency conversion or advanced number classification.

## 7. Phase 14 — Reference Profile Improvements

### 7.1. Profile Templates

Provide two options when creating a profile:

1. Personal Profile
2. Blank Profile

The Personal Profile should contain the following predefined fields:

- Full Name
- First Name
- Middle Name
- Last Name
- Phone Number
- Email Address
- Date of Birth
- Address Line 1
- Address Line 2
- City
- State
- PIN / ZIP Code
- Country

Requirements:

- All template fields must initially be empty.
- All fields must be optional, editable and removable.
- Allow adding custom fields.
- Preserve leading zeros in reference values.
- Do not automatically derive first or last names from the full name.
- Preserve existing profiles without requiring migration to the new template.

### 7.2. Direct Reference Value Capture

- Provide a capture action beside each reference field.
- Allow the user to select the reference field to update.
- Activate the shared selection engine.
- Allow clicking a webpage element or drawing a rectangular selection.
- Extract the corresponding visible text or form value.
- Display captured candidates when the selected region contains multiple values.
- Allow the user to choose the intended value.
- Populate the selected reference field.
- Show a preview and request confirmation before replacing an existing reference value.
- Clearly display the active profile and target reference field.
- Cancel or re-confirm capture if the selected profile changes during the operation.
- Preserve existing verification invalidation behaviour when reference values change.
- Preserve original temporary and persistent storage rules.

Do not introduce automatic extraction of entire customer profiles or AI-based document extraction.

## 8. Phase 15 — Verification Mapping and Bulk Verification

Objective: Verify multiple form fields against an active reference profile with minimal user interaction.

### 8.1. Form Detection

- Detect supported form fields on demand.
- Identify meaningful field labels using associated labels, input names, IDs and accessibility attributes.
- Read current form field values.
- Exclude sensitive or unsupported fields.
- Display detected form fields in the Verification interface.
- Provide a refresh action to detect changes in the form.

### 8.2. Automatic Mapping

- Attempt to map reference fields to corresponding webpage fields.
- Use simple normalized field names and a small built-in alias dictionary.
- Use semantic input attributes where available.
- Support common aliases such as:
  - Full Name: Customer Name, Applicant Name
  - First Name: Given Name
  - Last Name: Surname, Family Name
  - Phone Number: Mobile, Contact Number, Telephone
  - PIN Code: Postal Code, ZIP Code
  - State: Province
- Clearly distinguish suggested mappings from confirmed mappings.
- Do not automatically accept ambiguous mappings.
- Allow users to review, confirm, modify or reject suggested mappings.
- Keep distinct fields separate, including Full Name, First Name and Last Name.
- Do not infer field mappings merely because two values happen to match.
- Do not map empty reference values as if they were verified information.

### 8.3. Manual Mapping

- Allow users to select a reference field.
- Allow users to select its corresponding webpage field using the shared selection engine.
- Allow editing and removing mappings.
- Support mapping multiple webpage fields to the same reference field where appropriate.
- Clearly display both sides of each mapping.

### 8.4. Saved Mappings

- Allow explicitly saving confirmed mappings for repeated use.
- Associate saved mappings with the appropriate website and form context.
- Store only field associations and necessary identifiers.
- Do not store customer reference values inside mapping templates.
- Allow reuse of mappings with different reference profiles.
- Validate saved mappings against the current form before reuse.
- Mark missing or ambiguous mappings as unresolved.
- Allow deleting saved mappings.
- Do not silently reuse mappings for unrelated forms.

### 8.5. Verify All

- Provide a prominent Verify All button.
- Read the latest values from all confirmed mapped fields.
- Compare them against the active reference profile.
- Reuse existing comparison and normalization logic.
- Display expected and actual values.
- Display matched, mismatched and unverified statuses.
- Provide short deterministic verification explanations.
- Maintain verification checklist results.
- Allow individual fields to be verified again.
- Preserve existing highlight-to-verify functionality.
- Invalidate stale verification results when relevant reference values or mappings change.
- Do not present captured results as continuously updated.

Verification must compare values against reference data, not simply validate field formats.

Do not automatically correct mismatches, fill fields or submit forms.

### 8.6. Reference-Aware Form Overview

Display a compact overview containing:

- Active reference profile.
- Number of detected supported form fields.
- Number of mapped fields.
- Number of unmapped fields.
- Number of matched fields after verification.
- Number of mismatched fields after verification.
- Number of unverified fields.

Allow filtering by:

- All fields
- Mapped fields
- Unmapped fields
- Mismatched fields

Clearly distinguish mapping coverage from verification success.

Never imply that the entire form has been verified when only a subset of fields has been checked.

Verification should remain on demand.

Do not introduce continuous monitoring or AI-based mapping.

## 9. Phase 16 — Detailed Form Differences Page

Objective: Provide a more readable comparison experience for lengthy forms.

Requirements:

- Preserve the existing Form Differences side panel interface.
- Provide an Open Detailed Comparison button.
- Open an extension-owned comparison page in a new Chrome tab.
- Display previous and current form values side by side.
- Use a layout inspired by GitHub and VS Code difference views.
- Display field labels and checkpoint information.
- Highlight removed or previous values.
- Highlight added or updated values.
- Clearly distinguish populated, modified and cleared fields.
- Display a change summary.
- Allow switching between changed fields only and all comparable fields.
- Support the existing initial snapshot and checkpoint comparisons.
- Preserve the selected comparison when opening the detailed page.
- Support existing light, dark and system themes.
- Keep long text values readable.
- Reuse the existing form comparison logic.

### Data Handling

- Keep comparison data in temporary extension-owned storage.
- Do not place form values or personal information in URL parameters.
- Use an opaque comparison or session identifier if needed.
- Scope comparison data to the correct source tab and document.
- Handle expired or invalid comparison sessions gracefully.
- Clear obsolete comparison data according to existing session rules.
- Do not expose comparison data to host webpage scripts.

Do not introduce external diff libraries, automatic restoration or form correction.

## 10. Phase 17 — Quick Actions Toolbar

Objective: Provide convenient actions directly beside highlighted webpage content.

Requirements:

- Provide a small contextual toolbar when supported text or form values are highlighted.
- Activate the toolbar only when Form Helper has been explicitly enabled for the current webpage.
- Provide actions:
  - Add to Calculator
  - Save as Reference
  - Verify Against Reference
  - Copy
- Reuse existing feature logic and messaging.
- Position the toolbar near the selected content without covering it where practical.
- Keep the toolbar within viewport boundaries.
- Preserve the captured selection when the user interacts with the toolbar.
- Dismiss the toolbar when the selection is cleared, Escape is pressed or the action completes.
- Dismiss or suppress the toolbar while rectangular selection mode is active.
- Allow users to disable the toolbar.
- Respect existing sensitive field exclusions.
- Keep styling isolated from host webpage styles.
- Use simple icons and accessible labels.
- Clean up all injected elements and listeners appropriately.

The toolbar must not display stored reference data, verification results or other sensitive information inside the host webpage DOM.

Only action controls should appear in the toolbar.

Retain existing right-click actions as a fallback.

Do not introduce floating extension windows or broad website permissions.

## 11. Phase 18 — Workflow Improvements

### 11.1. Locate Field

Objective: Allow users to navigate directly to fields requiring attention.

Requirements:

- Provide a Locate Field action for mapped verification results.
- Reuse existing field navigation functionality from Form Differences.
- Scroll to the corresponding webpage field.
- Temporarily highlight its boundary.
- Remove the highlight automatically.
- Do not modify the field value.
- Do not activate the field or trigger form submission.
- Validate that the field still belongs to the correct tab and document.
- Handle missing or ambiguous fields gracefully.

Support the existing side panel comparison interface and the detailed comparison page where practical.

### 11.2. New Record

Objective: Simplify repetitive customer or application processing.

Provide an explicit New Record action with confirmation.

Clear:

- Current calculator values.
- Previous verification checklist results.
- Current form snapshots.
- Current form checkpoints.
- Temporary comparison data.
- Active selection sessions.

Retain:

- Reference profiles within their existing storage lifetimes.
- Saved field mappings.
- Theme preference.
- User settings.
- Existing privacy settings.

Clear the active reference selection or require explicit confirmation of the profile before starting the next verification.

Do not silently continue verifying a new record against the previous customer's reference profile.

Apply the reset to the intended working session. Do not clear unrelated tab-specific sessions.

Never clear or modify the actual website form.

## 12. Phase 19 — Integration and Regression Testing

Verify all four primary modules and all new enhancements.

Test:

- Individual and rectangular selection.
- Selection cancellation and cleanup.
- Number capture and deselection.
- Existing calculator operations.
- Personal and blank reference profiles.
- Existing profile compatibility.
- Direct reference capture.
- Reference overwrite confirmation.
- Automatic mapping.
- Ambiguous mapping handling.
- Manual mapping.
- Saved mapping reuse.
- Verify All.
- Mapping coverage and verification counts.
- Detailed form comparison.
- Temporary comparison storage.
- Quick Actions Toolbar.
- Locate Field.
- New Record.
- Tab and document session isolation.
- Reference changes and stale result invalidation.
- Sensitive field exclusions across all capture paths.
- Theme compatibility.
- Side panel close and reopen behaviour.
- Service worker lifecycle.
- Normal website functionality and form submission.
- Absence of remaining Scroll Map functionality.
- Absence of unnecessary dependencies or permissions.

Include negative tests for missing fields, navigation during selection, duplicate elements and ambiguous mappings.

Create or update the existing local HTML test page using fictional data only.

Do not claim browser-based tests were performed unless they actually ran.

## 13. Privacy and Security

All existing privacy and security requirements remain applicable.

Additional requirements:

- Apply sensitive field exclusions consistently across every selection and capture mechanism.
- Exclude sensitive controls before extraction wherever possible.
- Do not expose reference profiles or comparison data to host webpage scripts.
- Validate messages and their associated tab, document and session context.
- Render captured content safely.
- Avoid unsafe innerHTML usage.
- Use temporary storage for session-specific form data.
- Persist only explicitly saved reference profiles, mappings and necessary preferences.
- Do not log captured values or personal information.
- Do not make external network requests.
- Do not introduce unnecessary permissions.
- Do not claim sensitive field detection is infallible.

## 14. Out of Scope

- Scroll Map.
- Floating extension windows.
- AI-based extraction and field mapping.
- Screenshot capture and OCR.
- Automatic form filling.
- Automatic correction.
- Automatic submission.
- Continuous verification.
- Cloud storage and synchronization.
- External libraries.
- Advanced diff algorithms.
- Automatic customer profile extraction.
- Browser workflow automation.

## 15. Acceptance Criteria

The v1.2.0 release is complete when:

- Scroll Map has been fully removed.
- Users can select webpage content using clicks or rectangular selections.
- Calculator users can capture multiple numbers and deselect unwanted values.
- Reference profiles support personal and blank templates.
- Reference fields can be populated using webpage selections.
- Verification supports suggested and manual mappings.
- Confirmed mappings can be saved and reused.
- Users can verify all mapped fields in one action.
- Mapping coverage and verification outcomes are clearly displayed.
- Form differences can be reviewed in a dedicated comparison page.
- Quick Actions Toolbar reduces unnecessary interaction steps.
- Users can locate associated form fields.
- Users can start a new record without carrying over inappropriate session data.
- All remaining original functionality works correctly.
- Existing themes and side panel behaviour remain functional.
- All processing remains local, read-only and efficient.
- Required acceptance tests have been completed.

Keep the implementation simple. Implement only functionality necessary to satisfy these requirements.
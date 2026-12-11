# Form Helper v1.3.0

Build on the released v1.2.0 extension. Apply these changes alongside the original requirements and the v1.2.0 enhancements.

## Phases 20–22

- Move the existing Quick Actions preference to an accessible switch in the side panel header. Keep its saved value, device-wide behavior, and default.
- Ease shared selection hover outlines over 150 ms. Keep drag rectangles responsive, respect reduced motion, and leave capture geometry and cleanup immediate.
- Mark the target reference field's Capture button with a dark fill and **Capturing…** through selection and candidate review. Clear the state when the operation ends.

## Phase 23

Compare an initial snapshot or named checkpoint to the current form or another checkpoint in the same form session. Default to **Initial snapshot → Current form**. Show the two sources and available timestamps in the detailed view. Keep live field navigation for current-form comparisons. Preserve existing session data and retire results when a referenced checkpoint or the source form session expires.

## Phase 24

Allow the user to capture, preview, and explicitly download a plain-text **Pre-submission copy** of the selected connected form, even before any checkpoint exists. Include a capture timestamp, form label and eligible field labels and values. Apply the existing exclusions before reading, show skipped values, omit URL and identifier metadata, and keep the preview transient. The user-saved file is the sole exception to the temporary lifetime of form copies. Leave submission to the website.

## Acceptance

Review the five phases together for regressions, data isolation and privacy. Keep existing permissions, dependencies and minimum Chrome version. Record automated checks and native Chrome acceptance separately. Update the manifest version only after required Chrome checks pass.

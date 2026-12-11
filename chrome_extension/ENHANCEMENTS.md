# Form Helper — UI and UX Enhancements

## 1. Objective

Improve the visual appearance and usability of the existing stable Form Helper Chrome extension.

Preserve all existing functionality defined in REQUIREMENTS.md.

The extension must continue using the native Chrome side panel.

## 2. Development Constraints

- All instructions in AGENTS.md remain applicable.
- All development must remain inside the current extension directory.
- Do not access or modify files outside the current directory.
- Do not execute Git commands.
- Do not rewrite existing working functionality unnecessarily.
- Preserve compatibility with existing stored data.
- Use vanilla JavaScript, HTML and CSS.
- Do not introduce third-party dependencies, frameworks or build tools.
- Do not introduce unnecessary browser permissions.
- Do not use external fonts, APIs or network resources.
- Keep implementations simple, efficient and maintainable.
- All original privacy and security requirements remain applicable.

## 3. Phase 8 — Visual Redesign and Themes

### 3.1. Colour Theme

Use a modern indigo and slate colour palette.

Light theme:

- Background: #F8FAFC
- Surface: #FFFFFF
- Primary: #4F46E5
- Primary text: #0F172A
- Secondary text: #64748B
- Border: #CBD5E1

Dark theme:

- Background: #111827
- Surface: #1E293B
- Primary: #6366F1
- Primary text: #F8FAFC
- Secondary text: #94A3B8
- Border: #334155

Use accessible colours for success, warning and error states.

Adjust colours where necessary to maintain readable contrast.

### 3.2. Theme Management

- Support light, dark and system themes.
- Use the system theme by default.
- Allow users to change the theme.
- Remember the selected theme using existing local storage mechanisms.
- Use CSS custom properties to avoid duplicated styles.
- Apply theme changes immediately.
- Respond to system theme changes when system mode is selected.

### 3.3. Header

- Display the extension icon and Form Helper title.
- Display a compact connection status indicator.
- Provide access to theme controls.
- Reserve space for the side panel close control introduced in Phase 9.
- Keep the header compact.

### 3.4. Feature Navigation

Provide compact navigation for the five existing modules:

- Calculator
- References
- Verification
- Form Differences
- Scroll Map

Requirements:

- Use simple inline SVG icons.
- Clearly distinguish the active feature.
- Provide accessible labels and tooltips.
- Ensure keyboard accessibility.
- Do not use external icon libraries.
- Adapt the navigation to narrow panel widths.

### 3.5. Content Layout

- Keep the header and feature navigation visible while feature content scrolls.
- Make the active feature content independently scrollable.
- Avoid unnecessary horizontal scrolling.
- Use consistent spacing and typography.
- Use rounded cards where appropriate.
- Reduce unnecessary borders and visual clutter.
- Ensure long values and labels remain readable.
- Preserve all existing controls and functionality.

### 3.6. Feature-Specific Appearance

Calculator:

- Display calculation results prominently.
- Clearly present captured numbers.
- Improve the appearance of inputs, operation selection and copy actions.

Reference Profiles:

- Clearly display the active reference profile.
- Improve the layout of profile and key-value management controls.

Verification:

- Clearly distinguish matched, mismatched and unverified results.
- Improve expected and actual value presentation.
- Keep verification explanations readable.

Form Differences:

- Clearly distinguish previous and current values.
- Improve checkpoint controls and change indicators.

Scroll Map:

- Integrate the existing scroll map into the redesigned interface.
- Preserve existing navigation and progress functionality.

### 3.7. Privacy Settings

- Move existing privacy settings into a collapsible section.
- Keep the section collapsed by default.
- Preserve all existing privacy controls.
- Do not remove or weaken sensitive field exclusions.

### 3.8. General UI Improvements

- Provide consistent button, input and dropdown styling.
- Clearly distinguish primary, secondary and destructive actions.
- Provide meaningful empty states and error messages.
- Provide visible keyboard focus indicators.
- Do not rely on colour alone to communicate status.
- Keep animations minimal.
- Ensure all existing functionality remains accessible.

## 4. Phase 9 — Side Panel Behaviour and State Preservation

### 4.1. Close and Reopen

- Provide a close panel button in the extension header when supported by Chrome.
- Close the native Chrome side panel using supported browser APIs.
- Allow reopening the panel using the extension toolbar icon.
- Preserve existing toolbar actions and context menu behaviour.
- Retain Chrome's native close button.
- Do not automatically open the panel without an appropriate user action.

The close action must release the screen space occupied by the side panel.

Do not simulate closing by hiding the interface content while retaining the panel width.

### 4.2. State Preservation

Closing and reopening the side panel must preserve existing session data, subject to the original session boundaries.

Preserve:

- Captured calculator values.
- Selected calculator operation.
- Active reference profile.
- Temporary reference profiles.
- Verification checklist results.
- Form snapshots and checkpoints.
- Scroll map session progress where available.
- Last selected feature.
- Selected theme.

Reuse existing storage and session management utilities.

Do not introduce persistent storage of sensitive information merely to preserve state.

Existing session clearing, navigation invalidation and tab isolation rules must remain applicable.

### 4.3. Browser Compatibility

- Detect whether the required side panel APIs are available.
- Use the correct tab-specific or window-specific panel context.
- Handle API failures gracefully.
- Fall back to Chrome's native close control when programmatic closing is unavailable.
- Do not introduce unsupported panel resizing techniques.

### 4.4. Performance

- Do not introduce continuous background processing.
- Avoid duplicate event listeners.
- Preserve existing cleanup behaviour.
- Ensure repeated close and reopen actions do not cause memory leaks.

## 5. Phase 10 — Integration and Regression Testing

Verify:

- All original extension features remain operational.
- Light, dark and system themes work correctly.
- Theme preferences are retained.
- Feature navigation works correctly.
- The interface remains usable at different panel widths.
- Header and navigation remain visible when content scrolls.
- Privacy settings remain accessible.
- Side panel close and reopen behaviour works correctly.
- Closing and reopening preserves appropriate session data.
- Tab and document session isolation remain intact.
- Existing stored reference profiles remain compatible.
- Sensitive field exclusions remain effective.
- Original webpage functionality remains unaffected.
- Form submission behaviour remains unchanged.
- No unnecessary permissions or dependencies have been introduced.
- No external network requests are made.

Update README.md, PLAN.md and PROGRESS.md as appropriate.

Only mark the enhanced release complete after the required acceptance tests pass.

## 6. Out of Scope

- Floating windows.
- Draggable interfaces.
- Injected webpage overlays.
- Narrow collapsed icon rails.
- Programmatic side panel width adjustment.
- Custom theme editors.
- New calculator operations.
- New verification capabilities.
- Changes to existing business logic unless required to fix a regression.
- Cloud synchronization.
- AI integration.

## 7. Acceptance Criteria

The enhanced extension must:

- Preserve all original functionality.
- Provide a modern and consistent appearance.
- Support light, dark and system themes.
- Provide compact and accessible navigation.
- Provide collapsible privacy settings.
- Support closing and reopening the native side panel.
- Preserve appropriate session state.
- Remain lightweight, secure and local-first.
- Require no new external dependencies or unnecessary permissions.

Prefer the simplest reliable implementation for every enhancement.
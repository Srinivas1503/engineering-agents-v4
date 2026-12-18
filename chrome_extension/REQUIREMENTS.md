# Form Helper — Requirements

## 1. Project Objective

Develop a simple, lightweight Chrome extension called Form Helper that assists users in calculating, verifying, comparing and navigating information on webpages and online forms.

The extension must provide five core modules:

1. Page Calculator
2. Reference Profile Manager
3. Smart Verification Checklist
4. Form Difference Checker with Checkpoints
5. Scroll Map

The extension must operate as a read-only assistance layer without modifying original form values or interfering with website functionality and form submission.

## 2. Development Scope

- The current project directory is the only permitted development directory.
- This directory is a subfolder of an existing Git repository.
- Do not read, create, modify, move or delete files outside the current project directory.
- Do not initialize another Git repository.
- Do not modify the parent repository's configuration, files or other projects.
- Do not create branches, stage files, commit, merge or push changes.
- All Git operations will be performed manually by the user.
- Do not install global dependencies or modify system configuration.
- Do not introduce external infrastructure or services.
- If a requirement cannot be completed within the permitted directory, report the limitation instead of accessing another directory.

## 3. Technology Stack

Use:

- Vanilla JavaScript (ES6+)
- HTML
- CSS
- Chrome Manifest V3
- Native Chrome Extension APIs
- Native DOM APIs
- Chrome Storage API
- SVG or CSS for the scroll map

Do not use:

- Python
- Node.js backend
- React
- TypeScript
- External databases
- External APIs
- AI or LLM services
- Docker
- Build tools
- Third-party dependencies

The extension must be directly loadable using Chrome's Load unpacked option.

## 4. Functional Requirements

### 4.1. Page Calculator

Objective: Perform calculations using numbers selected directly from webpages.

Requirements:

- Highlight numbers from webpage text or supported form fields.
- Provide an "Add to Calculator" right-click context menu option.
- Collect multiple numbers from webpages, including different tabs.
- Support manual number entry.
- Recognize common number formats, currency symbols, commas and decimals.
- Allow editing, removing and clearing collected numbers.
- Support:
  - Sum
  - Average
  - Difference
  - Multiplication
  - Division
  - Percentage
  - Unit price
- Clearly identify operands and their order when necessary.
- Display calculation results.
- Allow copying calculation results.
- Handle invalid input, empty input and division by zero gracefully.

Do not implement calculation history, scientific calculations, source navigation or automatic form filling.

### 4.2. Reference Profile Manager

Objective: Maintain reference information for different people or use cases.

Requirements:

- Create multiple reference profiles.
- Assign a name to each profile.
- Support custom key-value pairs.
- Add, edit and delete reference fields.
- Edit and delete profiles.
- Select an active reference profile.
- Clearly display the active reference profile.
- Allow manual entry of reference values.
- Allow highlighted webpage text to be captured through a "Save as Reference Value" context menu option.
- Keep reference profiles temporary by default.
- Allow users to explicitly save reference profiles persistently in local storage.

Example:

Customer A:
- Name: Ravi Kumar
- Phone Number: 9876543210
- City: Hyderabad

Customer B:
- Name: Suresh Kumar
- Phone Number: 9123456780
- City: Bangalore

Reference fields must be flexible and user-defined.

Do not implement CSV, Excel or JSON imports, exports, profile duplication or advanced profile management.

### 4.3. Smart Verification Checklist

Objective: Verify highlighted webpage information against reference data.

This feature is intended for data verification, not conventional form format validation.

For example, a phone number should be compared against the phone number stored in the active reference profile, rather than checking whether it contains ten digits.

Requirements:

- Allow highlighting text or supported form values.
- Provide a "Verify Against Reference" right-click context menu option.
- Compare highlighted information against the active reference profile.
- Attempt to identify the corresponding reference field using simple nearby labels or input names.
- Allow manual selection of the reference field when identification is uncertain.
- Never silently guess between multiple possible reference fields.
- Support exact matching.
- Support optional case-insensitive matching and basic whitespace normalization.
- Preserve meaningful differences, including leading zeros.
- Display expected and actual values.
- Add verification results to a checklist.
- Display verification statuses:
  - Matched
  - Mismatched
  - Not verified
- Display a short, deterministic explanation of the verification result.
- Display the number of matched and mismatched items.
- Allow individual checklist items to be removed.
- Allow the checklist to be cleared.
- Invalidate previous verification results when the active profile or corresponding reference value changes.

Example:

Reference profile: Customer A

Reference field: Phone Number

Expected: 9876543210

Actual: 9876543218

Status: Mismatched

Explanation: The last digit differs. Expected 0 but found 8.

Verification results represent the selected value at the time of verification. Users can highlight the value again to perform another verification.

Do not implement continuous verification, persistent field mapping, reusable verification templates, fuzzy matching, complex normalization or AI-based reasoning.

### 4.4. Form Difference Checker

Objective: Identify changes made to a form without affecting its values or submission.

Requirements:

- Detect standard HTML form fields.
- Support text inputs, number inputs, text areas, dropdowns, checkboxes and radio buttons.
- Allow the user to capture an initial form snapshot.
- Capture only supported, non-excluded field values.
- Compare current form values against the initial snapshot.
- Display previous and current values side by side.
- Identify newly populated, modified and cleared values.
- Display the total number of changed fields.
- Display meaningful field labels where available.
- Allow navigation to changed fields where possible.
- Perform comparisons on demand.
- Handle removed, unavailable or ambiguous fields gracefully.

Checkpoints:

- Allow users to create named checkpoints.
- Record checkpoint creation timestamps.
- Compare current form values against a selected checkpoint.
- Allow deleting checkpoints.
- Provide a reset option.
- Keep snapshots and checkpoints temporary.
- Maintain independent form sessions for different tabs and documents.
- Invalidate snapshots when navigating to unrelated pages or forms.

Do not implement continuous change monitoring, automatic restoration, automatic correction or form submission handling.

### 4.5. Scroll Map

Objective: Provide a miniature representation of a webpage for easy navigation, similar to the VS Code minimap.

Requirements:

- Generate a schematic minimap using DOM element positions.
- Represent headings, paragraphs and form fields.
- Display the current viewport position.
- Display overall scrolling progress.
- Track viewed and unviewed portions of the current webpage.
- Allow clicking a minimap location to navigate to the corresponding page position.
- Allow showing and hiding the minimap.
- Refresh the minimap when the page layout changes.
- Keep scroll event processing lightweight.
- Initially support the main document scroll container.

Viewed portions represent areas that have appeared in the viewport, not proof that the user has read their contents.

Do not implement screenshot-based minimaps, verification markers, calculator markers, advanced visualization or nested scroll container support.

## 5. User Interface

Use the Chrome side panel as the primary interface.

Provide five sections:

1. Calculator
2. References
3. Verification
4. Form Differences
5. Scroll Map

Checkpoints must be included within the Form Differences section.

Provide three right-click context menu actions:

- Add to Calculator
- Save as Reference Value
- Verify Against Reference

Additional requirements:

- Keep the interface compact, simple and professional.
- Clearly display the active reference profile where relevant.
- Use understandable status labels and visual indicators.
- Display meaningful empty states and error messages.
- Provide clear and reset options.
- Ensure all visible controls are functional.
- Keep tab-specific page sessions separate.
- Do not introduce unnecessary dashboards, animations or customization options.

## 6. Privacy and Security

- Perform all processing locally within the browser.
- Do not make external network requests.
- Do not transmit user data.
- Request the minimum necessary browser permissions.
- Prefer activeTab and on-demand content script injection.
- Avoid unrestricted website access.
- Exclude identifiable passwords, OTPs, CVVs and payment card credential fields from all capture paths.
- Do not allow explicit selection actions to bypass sensitive field exclusions.
- Allow users to exclude additional fields from monitoring and capture.
- Do not read uploaded file contents.
- Keep calculator values, verification results, form snapshots and checkpoints temporary.
- Persist reference profiles only with explicit user consent.
- Use chrome.storage.session for appropriate temporary data.
- Use chrome.storage.local only for explicitly saved profiles and necessary settings.
- Do not log personal information or captured values.
- Validate incoming messages and stored data.
- Render user-provided and webpage-derived information safely.
- Avoid unsafe innerHTML, eval and dynamically executed code.
- Provide an option to clear stored extension data.
- Never modify original form values.
- Never automatically click, trigger, intercept, block or delay form submission.
- Do not bypass Chrome security restrictions.

Sensitive field detection is best-effort. Do not claim that every sensitive value can be identified automatically.

## 7. Architecture and Code Quality

- Use a simple modular architecture.
- Separate background service worker, content scripts, side panel UI and feature-specific logic.
- Reuse common DOM reading, text selection, comparison and storage utilities where appropriate.
- Keep features independent wherever possible.
- Avoid unnecessary classes, factories, abstraction layers and design patterns.
- Avoid duplicate implementations.
- Do not create excessive files.
- Use clear and meaningful names.
- Keep code readable and maintainable.
- Account for Manifest V3 service worker suspension and restart.
- Do not rely on service worker global variables for important session state.
- Avoid continuous background processing.
- Avoid repeated full-page DOM scanning.
- Throttle scroll processing and debounce layout updates where needed.
- Clean up listeners and observers when no longer required.
- Handle unsupported webpages and elements gracefully.

## 8. Testing Requirements

Create a local test HTML webpage inside the project directory containing:

- Fictional customer details.
- Numbers and currency values.
- Standard HTML form fields.
- Empty and prepopulated values.
- Simulated sensitive fields.
- Checkboxes, radio buttons and dropdowns.
- A harmless form submission mechanism.
- Multiple sections for scroll map testing.

Test:

- Calculator operations and invalid inputs.
- Reference profile creation, editing, deletion and switching.
- Matching and mismatching reference values.
- Ambiguous reference field identification.
- Verification result invalidation.
- Initial snapshots and checkpoints.
- Modified, populated and cleared form values.
- Tab and page session isolation.
- Sensitive field exclusion.
- Scroll map navigation.
- Session clearing.
- Normal form submission without interference.

Test pure functions independently where practical using available tools.

Do not install testing frameworks or additional dependencies.

Clearly distinguish automated tests, manual browser tests and untested scenarios.

Do not claim that a feature was tested unless the test was actually performed.

## 9. Documentation

Maintain a concise README.md containing:

- Project overview.
- Supported features.
- Project structure.
- Chrome installation instructions.
- Usage instructions.
- Testing instructions.
- Browser permissions.
- Privacy and storage behaviour.
- Known limitations.

Maintain PLAN.md for the implementation plan.

Maintain PROGRESS.md for completed phases, testing results, known issues and pending work.

## 10. Implementation Phases

Phase 1: Extension foundation.

Phase 2: Page Calculator.

Phase 3: Reference Profile Manager.

Phase 4: Smart Verification Checklist.

Phase 5: Form Difference Checker and Checkpoints.

Phase 6: Scroll Map.

Phase 7: Integration, security, performance and compatibility testing.

Implement only the phase requested by the user.

Do not automatically proceed to subsequent phases.

## 11. Acceptance Criteria

The extension is complete when:

- Users can select numbers and perform calculations.
- Users can manage and switch between multiple reference profiles.
- Users can verify highlighted values against the selected reference.
- Verification results appear in a checklist with understandable explanations.
- Users can capture form snapshots and named checkpoints.
- Users can compare current values against previous snapshots.
- Users can navigate long webpages using the scroll map.
- All processing happens locally.
- Original forms and submission behaviour remain unaffected.
- The extension can be directly loaded into Chrome without build tools.
- All development remains within the project directory.

## 12. Development Principles

Keep implementations simple, efficient, reliable and maintainable.

Do not overengineer.

Do not introduce features beyond the finalized requirements.

Prefer straightforward native browser functionality over additional dependencies and complex abstractions.

Implement only what is necessary to satisfy the original requirements.

A small, working and reliable extension is preferable to a feature-rich but complicated application.


## Form Helper v1.4.2 – AI Usability and Reliability Improvements

### Objective

Improve the usability, reliability and documentation of existing Gemini AI functionality without changing the original extension features or introducing new dependencies.

### Phase 01 – AI User Interface Feedback

- Provide visible pressed, loading, success and error states for AI action buttons.
- Prevent repeated action execution while an operation is in progress.
- Provide clear confirmation when settings are saved, credentials are removed, access is granted or a response is copied.
- Distinguish locally saved settings from API credential authentication.
- Display the current AI request, validation and retry status.
- Display operation-specific success messages for References and Verification.
- Preserve existing Light, Dark and System themes.
- Preserve keyboard accessibility.

### Phase 02 – Custom AI Schema Enforcement

- Define the mapping response schema as a reusable JavaScript object.
- Include the schema and explicit output requirements in the LLM prompt.
- Implement local schema validation from scratch.
- Preserve operation-specific business rule validation.
- Accept valid raw JSON and JSON enclosed in a single complete Markdown code fence.
- Reject malformed, incomplete or schema-invalid output.
- Detect duplicate source mappings and duplicate JSON object properties.
- Generate targeted validation feedback for subsequent attempts.
- Preserve one initial attempt and a maximum of three retries.
- Preserve exponential backoff and cancellation.
- Differentiate invalid JSON, empty output, schema errors, token limits, stream failures and timeouts.
- Preserve streaming responses and separate failed attempts from validated final responses.
- Keep all LLM communication, prompt generation, response normalization, schema validation and retry logic in ai-service.js.
- Enforce appropriate mapping cardinality for Verification and Reference Population.

### Phase 03 – Documentation and Release

- Document AI architecture, prompts, schema, validation rules, streaming, retry mechanism and privacy protections in README.md.
- Update PROGRESS.md with implementation and testing evidence.
- Run existing and new automated regression tests.
- Perform manual Chrome acceptance testing.
- Update release version to 1.4.2 only after acceptance.

### Constraints

- All development must remain within the current Form Helper directory.
- Use existing JavaScript, HTML and CSS.
- Do not introduce Python, external backends or additional libraries.
- Do not use Gemini responseSchema or responseJsonSchema.
- Do not weaken metadata filtering, credential protection or user consent requirements.
- Do not transmit actual form values or stored profile values to Gemini.
- Do not automatically submit or modify website forms.
- Do not perform Git commits, branching, merging or tagging through Codex.
- Do not implement unrelated features or architectural redesigns.
- Keep implementation simple, readable and efficient.

## Form Helper v1.4.3 — Gemini Request Timeout

- Increase the default Gemini request timeout from 30 seconds to 180 seconds per attempt.
- Start the timeout at request dispatch and keep it active until the streamed response completes; partial answer fragments must not reset it.
- Preserve the initial attempt and maximum three retries, ordinary backoff of 400, 800 and 1600 milliseconds, rate-limit handling, streaming validation, cancellation and stale-context safeguards.
- Preserve all existing privacy, storage, permissions and local feature requirements.
- Run relevant regression tests and finalize v1.4.3 after manual confirmation of the timeout change.

# Development Instructions

## Project Scope

- Work exclusively within the directory containing this AGENTS.md file and its subdirectories.
- Do not access or modify files outside this directory.
- This project is a subfolder of an existing Git repository.
- Do not inspect unrelated projects or the parent repository.
- Do not initialize a Git repository.
- Do not execute Git commands. The user manages all Git operations.
- Do not install global tools or modify system configuration.
- If a task requires access outside the project directory, stop and report the limitation.

## Requirements

- Read REQUIREMENTS.md before implementing any feature.
- Treat REQUIREMENTS.md as the source of truth.
- Read PLAN.md and PROGRESS.md when available.
- Implement only the requested phase.
- Do not introduce new product features without approval.
- Do not modify REQUIREMENTS.md unless explicitly instructed.

## Implementation Principles

- Keep implementations simple, efficient and maintainable.
- Use vanilla JavaScript, HTML, CSS and Chrome Manifest V3.
- Prefer native browser and Chrome APIs.
- Avoid unnecessary dependencies, files, abstractions and design patterns.
- Reuse existing utilities where appropriate.
- Keep modules independent wherever possible.
- Do not introduce speculative functionality.
- Preserve all previously working features.

## Security and Privacy

- Keep all processing local.
- Do not make external network requests.
- Never intentionally capture sensitive credentials.
- Never log personal information.
- Never modify original form values.
- Never interfere with form submission.
- Request minimum browser permissions.

## Testing and Completion

- Test implemented functionality using available tools within the project scope.
- Use fictional test data.
- Check for regressions.
- Do not claim tests were performed unless they actually ran.
- Update PROGRESS.md after each phase.
- Update README.md where necessary.
- Report implemented changes, tests performed, known limitations and manual testing instructions.
- Stop after completing the requested phase.
- Do not automatically begin the next phase.

## Enhancement Development

- The original Form Helper extension is a stable, completed implementation.
- Read ENHANCEMENTS.md before implementing any enhancement.
- Preserve all original requirements in REQUIREMENTS.md.
- Implement only the requested enhancement phase.
- Reuse existing working code wherever possible.
- Prefer small, targeted changes over large rewrites.
- Avoid unrelated refactoring.
- Maintain compatibility with existing stored data.
- Do not introduce additional product features.
- Do not introduce new dependencies or unnecessary permissions.
- Preserve original privacy, security and session isolation requirements.
- Update PLAN.md and PROGRESS.md without removing previous development history.
- Perform regression checks after every enhancement.
- All existing project directory restrictions remain applicable.
- All Git operations will be performed manually by the user.

## Functional Enhancement Development — v1.2.0

- Read REQUIREMENTS.md, ENHANCEMENTS.md and ENHANCEMENTS_V2.md before implementing changes.
- ENHANCEMENTS_V2.md takes precedence where requirements explicitly conflict.
- Scroll Map is no longer part of the product and must not be reintroduced.
- Preserve all remaining stable functionality and existing stored data.
- Reuse a single selection engine across Calculator, References and Verification.
- Do not introduce AI, external services, dependencies or unnecessary abstractions.
- Treat automatic field mappings as suggestions until appropriately confirmed.
- Never report ambiguous, missing or unverified information as matched.
- Preserve the read-only nature of the extension.
- Apply privacy and sensitive field exclusions across every data capture mechanism.
- Keep development restricted to the current project directory.
- Implement only the requested phase.
- Avoid unrelated refactoring.
- Update PLAN.md, PROGRESS.md and README.md where relevant.
- Preserve historical development records.
- Perform regression checks after every phase.
- Clearly distinguish actual test results from pending manual tests.
- Do not execute Git commands. All Git operations are performed by the user.

## AI Enhancement Development — v1.4.0

- Read REQUIREMENTS.md, ENHANCEMENTS.md, ENHANCEMENTS_V2.md, ENHANCEMENTS_V3.md and ENHANCEMENTS_V4.md before implementing AI enhancements.
- ENHANCEMENTS_V4.md takes precedence where requirements explicitly conflict.
- Preserve all existing functionality and storage compatibility.
- AI is optional and must not become a dependency for existing functionality.
- Use vanilla JavaScript, HTML, CSS and native Chrome APIs.
- Do not introduce Python, backend services, AI frameworks or SDKs.
- Use Google AI Studio Gemini API through native fetch.
- Only explicitly authorized Gemini API requests containing reviewed sanitized metadata are permitted.
- Never send actual form or reference values to Gemini.
- Never expose API keys to content scripts or host webpages.
- Keep all LLM-specific prompt construction, API calls, streaming parsing, output parsing, custom validation and retry logic inside ai-service.js.
- Define the required JSON structure inside the prompt.
- Do not use responseSchema, responseJsonSchema or provider-enforced structured output functionality.
- Implement output schema validation from scratch using JavaScript.
- Allow a maximum of three retries after the initial attempt.
- Use one streaming request per attempt.
- Obtain the final response from the accumulated stream.
- Never apply partial, invalid or stale AI responses.
- Treat AI outputs as mapping suggestions requiring confirmation.
- Keep actual reference population and verification deterministic and local.
- Do not block unrelated extension operations while waiting for AI responses.
- Preserve all original privacy and session isolation requirements.
- Implement only the requested feature branch.
- Keep changes small, targeted and maintainable.
- Update PLAN.md, PROGRESS.md and README.md where appropriate.
- Preserve previous development history.
- Use fictional test data.
- Clearly distinguish mocked tests, native Chrome tests and live Gemini tests.
- Do not execute Git commands.
- Do not access or modify files outside the current project directory.
# Form Helper progress

## Version 1.4.3 release

Released in the project on 2026-12-19 following the user's manual confirmation that the increased Gemini timeout works and instruction to finalize v1.4.3. The manifest declares v1.4.3.

- Increased the default per-attempt timeout in `ai-service.js` from 30,000 to 180,000 milliseconds. Reviewed the existing request lifecycle and confirmed the timer starts at dispatch, covers the complete stream, and clears on completion, failure or cancellation. Stream fragments do not reset the timer.
- The existing maximum of four attempts, ordinary retry delays of 400, 800 and 1600 ms, rate-limit handling, cancellation, validation and privacy controls are preserved. No additional runtime logic was required.
- Updated the timeout expectations and added focused regression coverage for four timed-out attempts, unchanged streaming timers and cancellation cleanup. Updated the release version assertion in `tests/ai-feedback.test.cjs`.
- Updated `REQUIREMENTS.md`, `README.md`, `PLAN.md`, `PROGRESS.md` and the manifest for the release. The historical v1.4.2 release record below retains its original 30-second timeout and test evidence.

| Test category | Result |
| --- | ---: |
| `tests/ai-schema.test.cjs` | 179 passed |
| `tests/ai-feedback.test.cjs` | 115 passed |
| `tests/local-integration.test.cjs` | 68 passed |
| Total automated regression | **362 passed** |
| Runtime JavaScript parsing | 14 passed |
| Manual timeout acceptance | Passed, as confirmed by the user |

The automated suites ran in the available V8 environment with fictional data, mocked browser APIs, Gemini responses and timers; the three-minute delay was simulated. Native Chrome was not independently rerun by the agent. No live Gemini requests were made during finalization. The manifest changed only in its version, and application files match the manually confirmed timeout-adjusted source. No permission, dependency or unrelated functionality changes were introduced. No Git operations were performed.

**Limitations.** Four fully timed-out attempts with ordinary backoff consume 722.8 seconds of request and retry waiting, plus local processing. Provider deadlines and other failures can end requests sooner. The increased client timeout does not guarantee live model completion or compatibility. The remaining privacy and model limitations of v1.4.2 continue to apply.

## Version 1.4.2 release

Released in the project on 2026-12-19. The release approver explicitly confirmed that the v1.4.2 manual acceptance tests were completed successfully and approved release finalization. The manifest declares v1.4.2.

### Release summary

- Phase 01 adds visible AI settings and request feedback, operation guards, focus restoration and task-specific success messages for References and Verification.
- Phase 02 introduces the reusable response schema, raw and fenced JSON normalization, duplicate-property detection, structural and mapping-specific checks, precise validation feedback and bounded retries. Streaming, cancellation, credential-echo protection and final scope/configuration checks preserve the existing safeguards.
- Phase 03 documents the actual AI architecture, request metadata, schema and prompt, validation, privacy, retry handling and acceptance checklist. The retained local integration suite covers the existing feature workflows with mocked APIs. The final release-readiness review fixed the remaining normalized credential overlap and late configuration invalidation issues and expanded the documentation regression checks.

### Verified release results

| Test category | Result |
| --- | --- |
| `tests/ai-schema.test.cjs` | 177 passed |
| `tests/ai-feedback.test.cjs` | 115 passed |
| `tests/local-integration.test.cjs` | 68 passed |
| Final automated regression | **360 passed** both before and after the version update, using fictional data and mocked APIs in the available JavaScript V8 environment. |
| JavaScript parsing | All 14 runtime script bodies parsed in V8 after module import/export declarations were removed. |
| Manual Chrome acceptance | **Passed, as confirmed by the release approver on 2026-12-19.** Overall completion and approval were supplied; individual browser versions, fixture URL schemes and observations were not supplied. Native tests were not independently rerun by the agent during finalization. |
| Live Gemini | No live Gemini requests were made during finalization, and no live model compatibility results were supplied. Mocked automated tests remain distinct from manual approval and live model testing. |

### Release preparation and scope

Updated `manifest.json`, the release-version assertion in `tests/ai-feedback.test.cjs`, `README.md`, `PLAN.md` and this progress record. The final source comparison confirmed that the manifest changed only in its version and the retained runtime JavaScript, HTML, CSS, theme and fixture assets matched the reviewed candidate. The schema, prompt, metadata allowlist, credential handling, retry configuration and existing feature code were preserved. No dependencies, permissions, runtime functionality or Git operations were added. No release-blocking failures were found in the final regression suite.

### Remaining limitations

- Live Gemini model compatibility is not independently verified. Models may produce malformed, incomplete, incorrectly mapped or token-limited responses even with prompt guidance and controlled retries. The existing 4,096-output-token limit and bounded stream/answer sizes remain in effect. Local mapping controls remain usable when AI suggestions fail.
- Metadata filtering and sensitive-field exclusion are best-effort. Some eligible metadata may reveal context, and unapproved labels may require manual mapping. Users must review metadata before sending and confirm AI suggestions before using local values. Actual form and reference values stay local.
- API keys remain trusted session-only credentials. Browser-held credentials remain accessible to sufficiently privileged browser tools, and Chrome header encoding restrictions still apply. Removing the key cancels affected requests but cannot retract a request already dispatched to Gemini.
- The extension supports connected main-document capture, with Chrome restrictions on restricted pages and file URL permissions. Native selections and panel closing retain their existing compatibility constraints. See [README.md](README.md#known-limitations) and [permissions and privacy](README.md#permissions-and-privacy).

The following development and earlier release records preserve their original status, version and test evidence at each checkpoint. The v1.4.2 release approval recorded above supersedes its earlier pending acceptance entries.

## v1.4.2 final release-readiness review

Reviewed all three implementation phases against `REQUIREMENTS.md` on 2026-12-19. **Ready for manual Chrome acceptance; release approval remains pending.** The manifest remains at v1.4.1.

### Findings and fixes

- Credential-echo protection checked streamed text and decoded mapping reasons, but serializing a different JSON escape spelling for Final Response and Copy could create an exact credential overlap in the normalized JSON. The service now also checks the exact pretty-printed JSON representation before accepting a result. A fictional opaque credential with escaped backslashes reproduced the issue and is rejected by the new regression.
- The final panel scope check could finish after a committed credential or permission change whose browser change notification was still queued. The panel now rereads the current settings and optional host access after the local context check and compares the settings with the request configuration. Job identity and change notifications continue to protect cancellation and stale results. Failed configuration reads, revoked access and settings changes discard the result; cancellation during the additional local read also prevents publication. Local verification and import confirmation retain their existing freshness checks.
- README was clarified to describe the local candidate metadata reader and subsequent allowlist, the final settings/permission checks, credential protection of normalized JSON, positive `Retry-After` handling and all four local sections plus AI Response. The automated schema suite now compares the complete documented schema, both operation prompts and retry template, endpoint/header/generation settings, ordinary retry delays, timeout and rate-limit rules with actual source behavior, and runs the documented valid and invalid response examples through the real validator.

### Final automated regression results

The starting Phase 03 suites passed all 334 checks (155 schema, 111 feedback and 68 local integration). Expanded diagnostic runs against the pre-review implementation reproduced three failures: one normalized credential overlap and two late configuration invalidation cases. After correction, the full retained suites passed in the available JavaScript V8 environment using fictional data and mocked APIs.

| Suite | Executed result |
| --- | ---: |
| `tests/ai-schema.test.cjs` | 177 passed |
| `tests/ai-feedback.test.cjs` | 115 passed |
| `tests/local-integration.test.cjs` | 68 passed |
| Total | **360 passed** |

All 14 runtime JavaScript bodies also parsed in V8 after stripping module import/export declarations. The new documentation checks matched the actual complete schema, prompt and request configuration, and all documented response examples behaved as described. Comparisons with the pre-review source confirm that `MAPPING_RESPONSE_SCHEMA`, metadata projection/allowlist and session storage, the streamed credential filter, reference and verification feature modules, local feature modules, requirements, panel HTML/styles and manifest remain unchanged. The actual request generation configuration has only `candidateCount: 1` and `maxOutputTokens: 4096`; the prompt-based schema is enforced locally. Ordinary retry waits remain 400, 800 and 1600 ms with a maximum of four attempts, 30-second attempt timeout and the existing rate-limit handling. The retained tests cover the Phase 01 feedback and Phase 02 validation, streaming, retry, privacy and operation rules, plus the Phase 03 mocked local integration flows. No dependency or permission changes were made.

This final review modified `ai-service.js`, `sidepanel.js`, `tests/ai-schema.test.cjs`, `tests/ai-feedback.test.cjs`, `README.md` and this record. No unrelated feature was added. No pending failure remains in the retained automated suites.

### Outstanding acceptance and release decision

Native Chrome acceptance remains pending for every group in the [v1.4.2 checklist](README.md#v142-manual-chrome-acceptance-checklist). Use fictional data and install the mocked fetch before reviewed AI requests. Verify native keyboard and pointer interaction, themes, settings and permission changes, clipboard, rectangle geometry/exclusions, session restart and tab/document isolation, deterministic/manual workflows, both AI suggestion flows, checkpoints and unchanged form submission. The mocked suites are application-level evidence only; native Chrome behavior, model-specific SSE variants and live Gemini compatibility have yet to be demonstrated. No live API calls or Git operations were performed. Explicit manual acceptance approval is still required before the version update or release completion.

## v1.4.2 Phase 03 — Documentation, Integration and Release Preparation

Completed documentation and mocked integration regression testing on 2026-12-18. **Ready for manual Chrome acceptance. Release approval is pending.** The manifest still declares v1.4.1. Updating the version and marking the release complete require explicit approval of the native acceptance results.

| Phase | Implementation and review evidence |
| --- | --- |
| Phase 01 — AI feedback | Initial implementation passed 53 mocked checks; follow-up review corrected settings refresh, credential removal, overlapping permission/clipboard operations and focus restoration, then passed 104 checks. Subsequent regression suites retain the Phase 01 behavior checks. See the [Phase 01 record](#v142-phase-01--ai-user-interface-feedback). |
| Phase 02 — Schema enforcement and reliability | Initial implementation passed 122 schema and 107 integration checks. The review corrected credential-overlap guards, malformed SSE handling, terminal error precedence, cardinality, cancellation and stale-context application, then passed 155 schema and 111 feedback/integration checks. See the [Phase 02 review](#phase-02-follow-up-code-review). |
| Phase 03 — Integration and release preparation | Re-ran both retained suites, added a local integration harness, documented the actual architecture and prompt, and prepared release notes and native acceptance checklist. No confirmed production integration regression required a runtime change. |

### Executed integration tests

| Suite | Result | Scope |
| --- | ---: | --- |
| `tests/ai-schema.test.cjs` | 155 passed | Schema, prompt, raw/fenced JSON, duplicate properties, business rules, streaming, retries, terminal failures, cancellation, stale settings and privacy. |
| `tests/ai-feedback.test.cjs` | 111 passed | AI panel operations, timers, settings and permission feedback, credential storage and validation, References/Verification destinations, context invalidation, copying, theme resolution and manifest checks. |
| `tests/local-integration.test.cjs` | 68 passed | Calculator parsing/operations and session storage; canonical and blank profile creation, rename, select, delete and explicit persistence; capture and highlight verification; deterministic suggestions, manual/AI scope-checked confirmation, Verify All, saved mapping reuse, Locate Field; reference import preview, strict conflict check, stale value rejection and explicit local population; checkpoints, comparison, pre-submission copy and isolation; controlled rectangle collection and sensitive/user exclusion; validated selection handoff; theme, Quick Actions, panel choices, New Record and simulated browser restart. |
| Total | **334 passed** | Mocked functional and static checks. |

The three suites ran in the available JavaScript V8 execution environment with fictional fixtures. The new integration harness invokes the actual local feature modules with mocked Chrome storage, content-script form reads and controlled DOM rectangles. It uses a test-only deterministic digest fallback when the native Web Crypto API is unavailable; no cryptographic or browser layout conformance is claimed from this mock. The earlier historical release-test scripts are absent from this directory, so their historical counts were not rerun. All retained suites ran. No live Gemini request was made.

The final verification reran all 334 checks from disk, parsed all 14 runtime JavaScript bodies in V8 after removing module import/export declarations, and compared the complete README response-schema example to the actual `MAPPING_RESPONSE_SCHEMA` object. The schemas matched. Pre- and post-phase source reads matched for every runtime script, panel HTML, CSS, theme, requirements, manifest and both retained AI test files.

### Files and release scope

- Phase 01 and Phase 02 implementation files `ai-service.js` and `sidepanel.js`, and Phase 01 feedback markup/styles, are retained with the reviewed behavior. Their focused regression tests are `tests/ai-feedback.test.cjs` and `tests/ai-schema.test.cjs`.
- Phase 03 modified `README.md`, `PLAN.md` and this progress record, and added `tests/local-integration.test.cjs`. The README now distinguishes canonical reference profiles, reviewed request metadata and mapping response schema; documents the actual prompt, validation, streaming, retries, privacy boundaries, examples and troubleshooting; and provides the release summary and [manual Chrome checklist](README.md#v142-manual-chrome-acceptance-checklist).
- No production feature, dependency, permission or manifest change was required during this phase. No Git operation was performed.

### Native acceptance and pending release work

All checklist groups remain **pending** for v1.4.2. The Chrome and Node executables were unavailable on the command path used for these checks, and native testing was not performed. Historical native approval of v1.4.1 and earlier releases remains recorded below. The mocked tests establish application-level behavior; actual Chrome layout, focus, drag gestures, context-menu interaction, permission prompts, clipboard integration, real session restart and actual model-specific SSE compatibility remain unverified in this release. Use fictional data and the README's panel fetch mock for native acceptance. Any live model testing requires separate authorization.

There are no known unresolved failures in the retained automated suites. Known product limitations remain the restricted metadata vocabulary and best-effort exclusions, possible incorrect suggestions despite schema validation, finite stream and output limits, and model-dependent compliance with the prompt. The extension remains usable with AI disabled. After manual acceptance is explicitly approved, record the observed results and update the manifest to v1.4.2 in the release step. This entry does not constitute release approval.

## v1.4.2 Phase 02 — Custom AI Schema Enforcement and Reliability

Implementation and focused automated regression checks completed on 2026-12-18. Native Chrome acceptance remains pending.

- Defined `MAPPING_RESPONSE_SCHEMA` in `ai-service.js` and use its object, array, string, required-property, additional-property, length and pattern constraints for both the prompt and local structural validation. Input-specific allowed identifiers come from the existing sanitized metadata. Mapping-specific source coverage, source uniqueness and target cardinality are checked separately. Reasons retain the existing 160 JavaScript string-unit limit, nonblank requirement and control/format character exclusions.
- Completed answer text accepts raw JSON or a single complete Markdown code fence with an optional language tag. Invalid JSON, surrounding prose, incomplete or multiple fences, repeated decoded property names and unexpected properties are rejected. Duplicate detection walks the JSON tokens after syntax parsing and compares decoded property names within each object, including nested objects and escaped names. Raw streamed text remains available in the attempt view subject to the existing credential-protection checks.
- Verification retains shared target suggestions. The shared side panel now passes strict target uniqueness for Reference Population, while local import conflict handling and explicit confirmation remain unchanged. No feature module changes were needed.
- Retry diagnostics identify the failed constraint using expected schema properties, approved identifier lists and missing or duplicated approved IDs. Feedback uses these fixed or trusted values only, avoiding reuse of raw model output or unapproved identifiers. The AI Response panel shows validation errors and actual retry waiting times. Empty completed answers, invalid JSON/schema, duplicate object properties, invalid/duplicate IDs, missing coverage, token limits, incomplete streams, timeouts, authentication, permission and rate-limit failures have distinct diagnostics.
- Retained one initial attempt and up to three retries with ordinary delays of 400, 800 and 1600 ms, existing rate-limit behavior, cancellation, and the fixed Gemini endpoint and trusted session-only credentials. Token-limited output remains unvalidated even when its JSON is syntactically complete. Retained `candidateCount: 1` and `maxOutputTokens: 4096` for compatibility with configurable models. Retry prompts ask for compact JSON and concise reasons after a size or token limit. Large requests can still exceed the configured generation limit and require local mapping.
- **Executed:** the pre-change Phase 01 regression harness passed 104 checks. After implementation, `tests/ai-schema.test.cjs` passed **122 mocked schema and reliability checks** and the expanded `tests/ai-feedback.test.cjs` passed **107 mocked and static regression checks** in the available JavaScript V8 environment (229 total). The tests cover raw/fenced JSON, malformed and empty output, escaped/nested duplicate properties, unexpected/missing properties and types, reason bounds/unsafe characters, identifier and cardinality rules, bounded responses, split transport chunks, truncated/token-limited streams, specific retry prompts and delays, four attempts, cancellation during an active retry wait and streaming, authentication/permission failures, stale settings, metadata and credential security, and each feature's operation configuration. The mocked wire fixtures use ASCII JSON with Unicode escapes. Neither harness makes live Gemini requests.
- **Final checks:** all 14 runtime JavaScript bodies parsed in V8 after removing module import/export declarations. Compared the current sources with the pre-implementation reads and confirmed the sanitized metadata and configuration/storage code, credential-echo protection, reference and verification feature modules, canonical reference schema, HTML, styles, requirements and manifest were unchanged.
- Native Chrome rendering and acceptance tests, including actual Gemini model compatibility, remain pending. Follow the [Phase 02 manual checks](README.md#v142-phase-02-schema-and-retry-checks) using fictional credentials and mocked responses. The extension remains at v1.4.1. No dependencies, new permissions, provider-enforced schema settings or Git operations were introduced.

### Phase 02 follow-up code review

Reviewed correctness, reliability, privacy, maintainability and the References/Verification integration on 2026-12-18. The response schema remains the same single source for the prompt and local object, array, string and reason constraints. The completed-answer parser correctly rejects malformed JSON, unexpected types or properties, incomplete/multiple fences, and duplicate decoded property names, including nested and escaped names. It trims surrounding whitespace and unwraps a single complete fence without repairing invalid JSON. Approved identifier checks, source coverage and source uniqueness remain separate business rules. The following defects were reproduced and corrected.

- The expanded schema, serialized request body, URL and retry diagnostics could coincidentally contain the complete configured opaque credential even when the reviewed metadata did not. Dispatch now checks the full prompt, body and URL for credential overlap before sending, and validation feedback falls back to a safe error-category message if a specific diagnostic overlaps the credential. If safe dispatch is impossible, the request ends with a configuration error. Local credential saving still uses the existing opaque-key rules. The panel suppresses a model label that overlaps the credential. No raw model output is included in retry prompts. The original reviewed metadata, settings storage and streamed credential-echo filter remain unchanged.
- Duplicate keys in the SSE provider envelope, malformed candidate objects, invalid answer parts and malformed safety metadata could be silently ignored and allow a successful final response. The existing JSON token scan now rejects duplicate envelope properties as malformed stream data, and the stream reader checks the candidate and part shapes it consumes. Well-formed thought parts and standalone thought signatures remain excluded; a legitimate status-only STOP, usage metadata and optional DONE marker remain supported. Explicit safety failures take precedence over retryable provider errors, named deadline failures retain timeout diagnostics, and simultaneous timeouts cannot turn authentication/safety failures into retries.
- The reference-population rule depended on a permissive owner comparison and truthy configuration value. The panel now enables shared targets only for the explicit Verification owner, and the shared prompt and business-rule validator both require the Boolean value `true`. Reference Population remains strict; deterministic and manual mapping/conflict handling in the existing feature modules is unchanged.
- The form could change after the service's last context check and before the side panel applied its validated suggestions, especially while the final settings lock was pending. The panel now rechecks the reviewed form/profile scope and sanitized metadata immediately before publishing or applying a successful result. Job identity, cancellation and settings invalidation also guard this final local check. Existing confirmation and import scope checks remain in place.
- Cancellation during retry waiting could report the next attempt number even though no request was dispatched. It now clears the wait and returns with the current attempt number. The ordinary 400, 800 and 1600 ms waits, rate-limit bounds and four-attempt maximum are preserved.

The review reuses the same JSON token scanner and object-type check for response validation and stream checks, constructs the serialized request once per attempt before the settings lock, and retains the existing prompt schema, transport configuration and storage mechanism. No provider schema enforcement or validation framework was added. The changes are confined to the AI service, panel integration and focused regression tests.

**Executed tests.** The pre-review suites passed 122 schema/reliability and 107 Phase 01 regression checks (229 total). Expanded diagnostic runs against the pre-review source reproduced 17 failing assertions in 141 schema checks and four failing assertions in 111 panel checks. After the fixes and additional safety/stream coverage, **155 schema and reliability checks** and **111 feedback and integration checks** passed (266 mocked/static checks total) using the available V8 JavaScript environment. Coverage includes the complete original suites, credential overlap in request text and feedback, malformed SSE envelopes and parts, terminal provider errors, byte limits, cancellation and stale context at application time. An additional in-memory sweep of 40,450 fictional escaped-key and split-position combinations detected the credential without emitting its literal value. All 14 runtime JavaScript bodies parsed in V8 after removing module import/export declarations.

**Regression boundaries and limitations.** The pre-review and final source reads confirm the response schema, metadata allowlist, session configuration/storage, credential-echo filter, canonical reference schema, local References/Verification feature modules, HTML, styles, requirements and manifest are unchanged. Existing Phase 01 controls, final response display and copying passed the mocked panel regression suite. The local deterministic/manual confirmation paths were inspected; their historical native acceptance suite was not rerun. Native Chrome and live Gemini tests remain pending. In particular, actual model-specific SSE variants, Chrome context timing and user-visible retry feedback require the native mocked acceptance checks in README.md. The manifest remains v1.4.1. No live Gemini requests, dependency additions or Git operations took place.

## v1.4.2 Phase 01 — AI User Interface Feedback

Implementation and focused automated regression checks completed on 2026-12-18. Native Chrome acceptance remains pending.

- Added pressed, loading, success and error styling to the seven AI action buttons using the existing Light and Dark theme tokens. System continues to use the resolved theme.
- Save settings displays Saving... during local storage, blocks concurrent settings actions and reports Settings saved for approximately two seconds. Availability text explicitly distinguishes local configuration from Gemini credential authentication. Remove key, access requests, cancellation, response clearing and clipboard copying have action-specific feedback.
- Reviewed sends display waiting, streaming, validating, failed attempt and retry waiting statuses. The existing service emits a validation lifecycle notification immediately before its existing validator. The request and response contracts, retry policy and validation rules are unchanged.
- Successful mapping responses direct users to References or Verification according to the originating operation. Button feedback timers are cleared on replacement and panel exit. Settings refresh revisions, operation guards and existing request identity checks protect against late completions, overlapping settings changes, stale clipboard feedback and stale AI results.
- Added `tests/ai-feedback.test.cjs`, a dependency-free focused regression harness with fictional credentials, mocked controls, browser APIs, clipboard, timers and SSE. The **53 mocked checks passed** using the available JavaScript V8 execution environment. Coverage includes successful and failed settings writes, permission grants/denials/revocation, key removal failures, rapid clicks, timer replacement, out-of-order settings reads, both mapping destinations, stream and validation events, retry waiting/exhaustion, stale output, copy failure/success, cancellation, clear-data interaction and untrusted submissions. Both modified JavaScript files parsed successfully in V8.
- Native Chrome rendering, keyboard navigation, real storage, permission prompts and clipboard behavior have yet to be manually checked. Follow the Phase 01 checks in README.md with its existing mocked fetch. No live Gemini requests were made. The manifest remains at v1.4.1.

### Phase 01 follow-up code review

Reviewed the implementation against the v1.4.2 Phase 01 requirements and the recorded v1.4.1 behavior on 2026-12-18. The review confirmed and corrected the following issues in `sidepanel.js`.

- Late settings reads and notifications could replace the save confirmation, discard a failed-save model or enabled draft, or show contradictory permission feedback after a button timer expired. Settings operation messages now have their own lifetime, independent of temporary button labels. Reads preserve unsaved model and enabled edits, reconcile permission feedback with current access, and replace obsolete successful save feedback when the stored configuration changes. Credential input clearing on settings changes remains in place.
- Clear stored data superseded an in-flight settings operation and could release its guard before an outstanding native permission request settled. Clearing now suppresses the superseded action's feedback while keeping its operation guard until the actual action finishes. Existing session storage locking is preserved.
- Clearing a response while a clipboard write was pending allowed a new response to start a competing write. The Copy control now remains unavailable until the previous write settles. Its completion cannot replace a newer request's status or output.
- A failed settings read could disable credential removal even if a credential remained stored. Sending stays unavailable when settings cannot be read, while removal can be retried. The temporarily disabled settings controls and Copy also restore keyboard focus when appropriate, without moving it from another focused control or a different feature.

The review verified the seven native action buttons and their theme-based feedback, the two-second save label restoration, the local-storage confirmation wording, the request identity guards, credential removal and disable invalidation, streaming and retry waiting, cancellation, and the References and Verification success destinations. The shared AI service, prompt/response contract, validation rules, theme styles, HTML, manifest, permissions and credential storage mechanisms were unchanged during this review.

**Executed tests.** The existing 53-check Phase 01 suite passed before review changes. An expanded diagnostic run against the pre-review panel reproduced ten failing assertions out of 68 checks. After the fixes and additional service/security coverage, **104 mocked and static checks passed** in the available JavaScript V8 execution environment. The harness includes actual service calls with mocked session storage and SSE, split stream fragments, validation notifications, terminal 401/403 responses, four-attempt exhaustion, cancellation during streaming and retry waiting, post-validation settings/permission/context checks, trusted key storage, metadata and credential exclusion, and split credential-echo protection. It also exercises settings feedback and focus, permission and clipboard overlap, external configuration changes, theme resolution and the unchanged manifest permissions. All 14 runtime JavaScript bodies parsed in V8 after removing module import/export declarations. The historical v1.4.1 regression counts remain recorded below; the corresponding historical test scripts are not present in this directory. The retained Phase 01 harness is `tests/ai-feedback.test.cjs`.

**Pending native acceptance.** The mocked controls cannot establish actual Chrome rendering, OS theme changes, keyboard focus, permission-dialog timing or clipboard behavior. Use the [Phase 01 manual checks](README.md#v142-phase-01-ai-feedback-checks) with fictional credentials and mocked Gemini responses. Also verify keyboard focus returns after Save and Copy, failed saves preserve the editable model and enabled state, and clearing stored data during a pending settings action does not permit a second action before the first settles. No native Chrome or live Gemini tests were run during the review. No dependency, Git operation or version change was introduced.

## Version 1.4.1 release

Released in the project on 2026-12-18 after the release approver confirmed that the required manual acceptance tests for the Gemini API key validation fix passed. The manifest now declares v1.4.1. The following development entries preserve the original implementation, review and acceptance status of each checkpoint.

### Bug fixes included

- The old `^[A-Za-z0-9_-]{20,150}$` API key pattern rejected dots and other punctuation during save, session reads and request dispatch. The password input also capped keys at 150 characters. The shared opaque-key normalizer trims surrounding whitespace, rejects empty replacements, embedded whitespace and unsafe control or format characters, and preserves every other character. The masked input has no key length cap and uses the same validation for pasted credentials.
- The browser constructs the existing `x-goog-api-key` header before dispatch. Unsupported header values produce a fixed configuration error without a request. Explicit provider authentication failures stop retries, including streamed errors with a conflicting numeric code or concurrent timeout. Trusted session-only storage, fixed Gemini endpoint, reviewed metadata, credential-echo protection, custom response validation and bounded retry behavior remain in effect. Credential validation introduces no network request.
- The References import panel checks the existing approved-metadata rules before enabling AI suggestions, accepts required-field asterisks on approved labels, and explains unavailable AI suggestions and the target selection needed to enable local value preview. Generic fields without usable approved metadata can remain unresolved. [Reference import follow-up](#reference-import-ai-eligibility-follow-up)

### Release test evidence

| Test category | Result |
| --- | --- |
| Initial key fix | 305 mocked and static assertions (68 mocked requests) plus 2,359 follow-up panel, syntax and credential-echo assertions passed. |
| Key fix review | 1,554 mocked and static assertions (81 mocked requests) plus 1,600 randomized credential-echo cases passed. |
| Reference import follow-ups | 33 targeted mocked assertions and a rerun of the 1,554-assertion suite passed. A further 10 mocked panel assertions passed for the preview guidance. |
| Final release regression | 1,554 mocked and static assertions passed again against the latest application files, with 81 mocked Gemini requests. The suite exercised key normalization and privacy, streaming, terminal authentication errors, invalid-output retries, panel behavior, lifecycle, mapping and local features. |
| Required manual acceptance | Passed, confirmed by the release approver on 2026-12-18 for the key validation fix. Individual test results, Chrome version and fixture URL scheme were not supplied. Native Chrome tests were not rerun by the agent during release preparation. |
| Live Gemini | No live Gemini requests were made by the agent. No separate live Gemini test results were supplied. |
| Release preparation | 58 consistency assertions passed. The manifest changed only in version, all 20 runtime and fixture assets matched their pre-release SHA-256 hashes, the file inventory was preserved, and release links, historical records, acceptance confirmation and test counts were checked. |

The credential audit covered 31 release-project files including source, configuration, documentation and the fictional fixture. Known credential-signature, literal assignment, email, long numeric and high-entropy candidate scans, plus review of the findings and fixture data, identified no real credentials or sensitive user data. The local `chrome-profile/` directory is excluded by `.gitignore` and its private browser data was outside the release audit.

**Known limitations.** Chrome HTTP header encoding still applies when sending reviewed requests. Metadata filtering is conservative and generic or unapproved labels may need local mapping. AI suggestions require review, actual values remain local, and session-held credentials remain accessible to privileged browser tools. See [the v1.4.1 acceptance checks](README.md#v141-release-acceptance) and [permissions and privacy](README.md#permissions-and-privacy).

## v1.4.1 Gemini API key validation fix

Implemented on 2026-12-18. The old `^[A-Za-z0-9_-]{20,150}$` key pattern rejected dotted credentials during settings save, session reads and request dispatch. The password input also imposed a 150-character limit.

- `ai-service.js` now trims and validates opaque keys consistently without a prefix, character allowlist or fixed length. Empty replacement keys, embedded whitespace and unsafe control/format characters are rejected. Omitted replacements retain an existing key when saving other settings. Trusted session storage, the fixed Gemini endpoint, `x-goog-api-key` header and existing authentication error handling are retained. The credential-echo filter also handles ordinary JSON escapes for newly accepted punctuation.
- `sidepanel.html` and `sidepanel.js` remove the key length limit, pass raw key input to the service and reject embedded line breaks on paste before the password input can silently remove them. The settings error describes the actual local restrictions.
- **Executed:** 305 dependency-free V8 checks with mocked Chrome storage, permissions, abort/decoder and SSE transport (68 mocked requests). Covered dotted, short, long and punctuation-bearing keys, exact trimming and header preservation, invalid values, stored settings compatibility, key removal, fixed endpoint and reviewed metadata, HTTP and streamed authentication failures ending after one attempt, valid streaming mappings, invalid-output retries and four-attempt exhaustion, stale context, permission denial, credential echoes, Calculator, reference defaults, verification and form differences. Syntax checks used transformed ES modules. A further 2,359 V8 checks against the final service and panel changes covered syntax, mocked panel save/paste handlers, and split positions for literal and JSON-escaped credential protection and ordinary escaped output.
- **Pending native Chrome:** Follow the v1.4.1 key regression in [README.md](README.md#ai-02-native-chrome-checks-with-a-mock). Actual Chrome password input, browser fetch header handling and session lifecycle remain unverified in this fix. No live Gemini requests ran. Manifest version remains 1.4.0.

### v1.4.1 follow-up review

Reviewed against the v1.4.1 requirements and the AI integration, privacy, streaming and retry requirements in ENHANCEMENTS_V4.md.

- Confirmed that dotted, short, long and punctuation-bearing keys are accepted, surrounding whitespace is trimmed, and invalid replacements cannot overwrite saved credentials. The password input has no key pattern or length limit. The paste handler now uses the same normalization as storage and dispatch, including a paste containing only newlines that a password input would otherwise remove.
- Added native `Headers` construction before dispatch so a value the browser cannot represent in an HTTP header produces a fixed configuration error without a request or retry. Such characters are preserved in session settings. Authentication remains with Gemini, and the fixed endpoint, optional host permission, trusted session storage and existing header and credential-echo protections are retained.
- Fixed streamed provider error classification to honor an explicit authentication status even when a numeric error code would otherwise be retryable. Terminal authentication errors also retain their classification if a timeout occurs concurrently. HTTP 401/403, streamed authentication errors and other terminal failures make no output-validation retries. No additional network path was introduced.
- **Executed:** 1,554 dependency-free V8 assertions against the reviewed implementation, including 81 mocked Gemini requests. The checks covered 21 syntax/static assertions, 76 privacy assertions, 125 key validation assertions, 18 streaming assertions, 45 authentication assertions, 15 retry assertions, 7 lifecycle assertions, 1,205 credential-echo assertions, 25 mocked panel assertions and 17 local feature assertions. Mocked transport, headers, decoder, abort, Chrome storage and permissions exercised the actual service and panel handlers, reviewed metadata, fragmented UTF-8 and SSE framing, successful mapping, validated-only copy, invalid output retry limits, cancellation and key removal, deterministic mapping, verification, calculator and form differences. A separate 1,600 randomized credential-echo cases passed during the review of the existing filter, which was retained.
- **Pending native Chrome:** The README mock acceptance checks remain required for browser input and paste behavior, actual header conversion, native storage and permission lifecycle, and the full mapping workflows. No live Gemini requests ran. The manifest remains v1.4.0.

### Reference import AI eligibility follow-up

The reported Google Forms case had three named fields and a generic “Your answer” field. The custom reference fields for Name, Email and Phone number are eligible for deterministic mapping. Generic text fields without usable approved labels, groups or semantic hints are deliberately omitted from Gemini metadata. The import panel previously enabled AI whenever any unresolved source existed, even when the shared service would omit every remaining source.

- References now uses the shared metadata preparation to determine eligible unresolved sources when mappings load. When the remaining sources cannot be sent, the AI action is disabled and the status explains how to preview already mapped values or use manual mappings. Empty target profiles receive a specific message. The shared vocabulary filter also recognizes a trailing required-field asterisk on an otherwise approved label without sending arbitrary text.
- **Executed:** 33 targeted V8 assertions with fictional labels and five mocked import-panel scenarios. Verified deterministic mappings for the three named fields, exclusion of the generic field, local preview and selection of the three mapped values, mocked apply, safe required-marker normalization, mixed eligible and ineligible AI sources, and empty or fully mapped cases. Reran the 1,554-assertion service/panel/local regression suite with 81 mocked Gemini requests; all passed. The native Google Forms page and Chrome UI were not tested by the agent. No live Gemini requests ran and the manifest remains v1.4.0.
- Follow-up after the user reported the Preview values button was disabled: all three target dropdowns were set to Leave unresolved. The import status now explains that selecting at least one target enables preview, including when the last mapping is cleared. **Executed:** 10 additional mocked panel assertions passed for zero mappings, manual target selection, three selected mappings, local preview pairs, clearing mappings, existing suggestions, AI eligibility and an empty target profile. No live requests or native Chrome tests ran for this follow-up.

## Version 1.4.0 release

Released in the project on 2026-12-18. The release approver confirmed that all required manual acceptance checks passed. The manifest declares v1.4.0. The following release records and development entries preserve their original results and status at the time of each phase.

| Enhancement | Released functionality |
| --- | --- |
| AI-01 | Shared immutable canonical reference schema, stable built-in and custom field identities, customizable Personal and named templates, independent blank or template-created profiles, legacy profile and saved mapping compatibility, and rounded hover, drag and Locate Field selection indicators. |
| AI-02 | Sanitized structure-only form metadata, exact preview and explicit Send, optional Gemini configuration and host grant, session-only key, shared `ai-service.js`, prompt-based JSON contract, custom output validation and up to three retries. Incremental answer fragments and final validated output share the same completed stream. Verification offers AI suggestions for review and explicit confirmation, with local deterministic comparison. |
| AI-03 | Import from Form reuses confirmed, saved, deterministic, manual and optional AI mapping suggestions. Review and select locally read values, resolve competing sources and confirm overwrites. Freshness checks guard a single working-profile update. Explicit save controls persistence. |

Calculator, manual reference management and individual capture, deterministic and saved mapping, Verify All, Form Differences, comparisons, pre-submission copy, Quick Actions, Locate Field, New Record and themes remain available locally with AI disabled. Optional Gemini requests send reviewed sanitized metadata for mapping suggestions; actual captured values and comparisons remain local. The key is stored in trusted session storage and sent in the Gemini authentication header. The only optional host permission is the Gemini API origin.

### Release test evidence

| Test category | Result |
| --- | --- |
| Final integration review | 676 mocked service, worker, UI, compatibility, fixture and static checks plus 43 mocked content-script checks passed (719 total). See [integration review](#v140-final-integration-review). |
| Final privacy and security audit | 704 mocked service, worker, UI, compatibility, fixture and static checks plus 43 mocked content-script checks passed (747 total). See [privacy and security audit](#v140-final-privacy-and-security-audit). |
| Required manual acceptance | Passed, as confirmed by the release approver on 2026-12-18. Individual observed results, Chrome version and fixture URL scheme were not supplied. Native Chrome tests were not rerun during release preparation. |
| Live Gemini | No execution recorded. The implemented streaming, validation, retry and privacy paths were tested with mocked responses. |
| Release preparation | 37 consistency assertions passed. Compared the manifest against the reviewed version, verified that only its version changed, matched SHA-256 hashes of all 20 other runtime and fixture assets, checked release documentation links and status, and verified preservation of the previous audit record. No functional test suite was rerun during this documentation-only preparation. |

**Known limitations.** Capture requires an explicitly connected main document and supported controls. Sensitive-field detection and metadata filtering are best-effort, and approved vocabulary and form structure can reveal sensitive context. Validated suggestions can still be semantically wrong and need review. Browser-held keys are available to privileged browser tools; removal cannot recall an already dispatched request or revoke the provider credential. Provider availability, supported model IDs and rate limits may vary. See [permissions and privacy](README.md#permissions-and-privacy), [known limitations](README.md#known-limitations), and the [regression checklist](README.md#v140-release-acceptance).

## Version 1.3.0 release

Released in the project on 2026-12-11. The manifest declares 1.3.0. The release adds the header Quick Actions switch, eased picker hover, active reference capture feedback, comparisons between saved checkpoints, and an explicit text download of eligible pre-submission form values.

**Native Chrome checks passed.** Ran the fictional fixture on loopback HTTP in an isolated headless Chrome 158.0.8127.108 profile with the final manifest version. Verified keyboard operation and storage of the Quick Actions preference, hover easing with reduced-motion support and Escape cleanup, reference selection and review in three themes, both comparison directions and detailed-view expiry after checkpoint deletion, and availability of Locate Field for live comparisons. Verified that the text download matched its preview, omitted the configured exclusion, survived form submission, and could be reopened after Chrome restarted. Normal fixture submission navigated and cleared the pending preview.

**Test setup.** Chrome loaded the actual v1.3.0 manifest. The automated fixture run used an isolated copy of the same runtime with a loopback-only host grant because the DevTools toolbar trigger did not supply the normal active-tab grant. The release manifest retains the original permissions and minimum supported Chrome version. The automated native run used one Chrome version and focused on the changed workflows. The preceding development checks record 130 syntax, wiring, mocked behavior, and authorization checks.

## Version 1.3.0 development

| Phase | Result |
| --- | --- |
| 20 · Quick Actions switch | The persisted preference now appears in the panel header. Mocked checks covered the default, setting validation, and clearing stored data. |
| 21 · Shared hover feedback | Hover outlines ease over 150 ms. Mocked checks covered the first hover, target changes, reduced motion, drag tracking, and Escape cleanup. |
| 22 · Reference capture feedback | The active button displays Capturing… through candidate review. Mocked checks covered rerendering, focus restoration, apply, cancellation, profile changes, failures, and disconnects. |
| 23 · Checkpoint comparisons | Added ordered comparison of saved snapshots to both views. Mocked checks covered both directions, identical and unavailable values, deleted checkpoints, replaced forms, earlier session records, and live comparisons. |
| 24 · Pre-submission form copies | Added a transient preview and explicit text download. Mocked checks covered reading without a checkpoint, skipped values, exclusion checks before value access, exact preview serialization, and rejection of stale tab, document, form, record, and exclusion contexts. |

**Integration and security review.** Passed 130 syntax, wiring, mocked behavior, and authorization checks. Reviewed the runtime changes for read-only capture, local processing, unchanged permissions, and temporary extension storage. Verified the copy uses the existing field exclusions, omits fallback field identifiers and form URLs, and uses plain text and a generic filename. The browser-managed download is outside extension storage.

Native Chrome acceptance was pending at the end of implementation. The [v1.3.0 release record](#version-130-release) documents the subsequent browser run.

## Version 1.2.0 release

Released in the project on 2026-12-11. The release approver reported that all required native Chrome acceptance tests passed. This release preparation did not rerun those browser tests. The manifest declares v1.2.0, and the preceding [readiness review](#v120-final-release-readiness-review) remains the record of the build before approval.

- **Four primary sections.** Removed Scroll Map, including its interface, runtime code and fixture controls. A legacy choice of that section falls back to Calculator.
- **Shared selection and Calculator.** One engine supports click and rectangular capture with cancellation and sensitive-field exclusions. Calculator collects multiple numbers from a region and calculates with the entries the user keeps selected.
- **References.** Personal and Blank Profile templates support optional and custom fields. Direct field capture supports candidate selection and confirmation before overwriting an existing value.
- **Verification.** Automatic mappings remain suggestions until confirmed. Users can map fields manually, save and reuse confirmed associations, and run **Verify All** on the current form. The reference-aware overview shows coverage, expected and actual values, outcomes, explanations, and filters.
- **Form Differences.** The detailed page shows previous and current values side by side, with checkpoint information and changed-only and all-fields views.
- **Workflow.** The Quick Actions Toolbar offers Calculator, reference capture, verification and Copy. **Locate Field** scrolls to an associated control and briefly outlines it. **New Record** clears the shared calculator and the invoking tab’s working data after confirmation, keeps saved profiles and mappings, and requires profile confirmation before verification.

**Release checks.** Reran 701 mocked regression, integration, fixture and static assertions against the v1.2.0 manifest. All passed. All 10 JavaScript files, the fixture script and the manifest parsed successfully. The runtime comparison against the reviewed build found only the manifest version change. Chrome permissions and the minimum supported version are unchanged. The earlier readiness review separately recorded 10 compatibility checks with representative v1.1.0 storage.

Known limits remain. Sensitive-field detection is best-effort, and capture is limited to explicitly connected main documents and supported controls. Native highlights for the context menu and Quick Actions are limited to one text node. Clipboard access and the programmatic panel close control depend on Chrome. Saved mapping reuse requires stable, unique form and field identifiers. [Known limitations and regression checklist](README.md#known-limitations)

## Version 1.1.0 release

The release approver reported that the required manual Chrome acceptance tests passed and approved the enhancement release on 2026-12-11. This entry and the earlier reviews retain the status recorded at the time.

- Added a modern side panel interface with independently scrollable content and compact, keyboard-accessible feature navigation.
- Added Light, Dark, and System themes with a saved preference, and Privacy settings that start collapsed.
- Added native panel closing where Chrome supports the API, with Chrome’s native close control as the fallback and reopening through the toolbar.
- Preserved the last feature and calculator operation for the browser session. Calculator entries, working profiles, verification results, snapshots, checkpoints, and Scroll Map coverage retain their existing lifetimes and applicable tab or document boundaries.

Final version check passed. The manifest change is limited to the version field, and all 628 automated assertions passed again with mocked Chrome APIs and fictional DOM data.

## Completed

| Work | Status | Result |
| --- | --- | --- |
| Planning | Complete, 2026-12-10 | Reviewed AGENTS.md and REQUIREMENTS.md in full. Inspected the extension directory and created [PLAN.md](PLAN.md) and this log. |
| Phase 1 · Extension foundation | Implemented, 2026-12-10 | Added the MV3 worker, side panel and five-section navigation, on-demand main-document connection, validated messages and storage, reusable field exclusions, clear-data control, and local fixture. Real Chrome verification is pending. |
| Phase 1 review | Complete, 2026-12-10 | Reviewed the implementation against AGENTS.md, REQUIREMENTS.md and PLAN.md. Fixed stale selection results, gesture routing across frames and pages, connection targeting after tab switches, and unsaved exclusions being overwritten by another panel. Reduced panel refreshes for unrelated tab state and added tab replacement cleanup. |
| Phase 2 · Page Calculator | Implemented, 2026-12-10 | Added the selection action, a shared session list across tabs, manual entry, edit, remove, clear, all seven operations, and result copying. Capture reuses source validation and field exclusions before reading any selected value. Updated the fixture and Chrome walkthrough. |
| Phase 2 review | Complete, 2026-12-10 | Fixed silent paste truncation, arithmetic range edge cases, capture of CSS-masked values, stale results after a storage failure, and calculator drafts left by the privacy clear action. Simplified list controls to use one event handler. |
| Phase 3 · Reference Profile Manager | Implemented, 2026-12-10 | Added named profiles and editable custom fields, active profile selection, tab-scoped capture drafts, and explicit local saves. Temporary profiles and edits live in session storage. |
| Phase 3 review | Complete, 2026-12-10 | Reset capture-backed edits on tab or document changes, restricted panel responses to the active profile’s fields, and skipped reference refreshes when calculator or diagnostic status alone changes. Added explicit feedback and retry behavior if deleting the saved copy succeeds but deleting the working copy fails. |
| Phase 4 · Smart Verification Checklist | Implemented, 2026-12-10 | Added Verify Against Reference, exact and optional normalized string comparison, unique label and name matching, manual field choice, and document-scoped checklists. Profile and field changes invalidate affected results across tabs. The production verification action replaces the Phase 1 eligibility menu. |
| Phase 4 review | Complete, 2026-12-10 | Made excessive or malformed label hints require manual choice, kept that choice through checklist refreshes, and made case and whitespace option updates independent. Rejected incomplete stored matches, excluded masked sources before label metadata reads, and limited field-picker data to checklists with unresolved items. |
| Phase 5 · Form Difference Checker and Checkpoints | Implemented, 2026-12-10 | Added form selection, initial snapshots, named timestamped checkpoints, on-demand comparisons, navigation, deletion and reset. Sessions are temporary and scoped to the tab, document and form. |
| Phase 5 review | Complete, 2026-12-10 | Prevented false changes when dropdown options are rebuilt, distinguished valid blank-valued choices from placeholders, and included the owning form in control identity. Navigation checks only the target for exclusions and visibility. Reopening the already active panel avoids redundant discovery. |
| Phase 6 · Scroll Map | Implemented, 2026-12-10 | Added a document-scoped SVG schematic, viewport and progress, viewed coverage, map navigation, layout refresh, and observer cleanup. The map uses geometry only and keeps coverage in memory. |
| Phase 6 review | Complete, 2026-12-10 | Preserved the live map during same-document reconnects, paused tracking when the side panel is hidden, and clipped geometry at vertically clipping containers. Coalesced mutation bursts, skipped duplicate viewport updates, and updated the viewport and viewed shading without rebuilding SVG nodes. |
| Phase 7 · Integration, security and compatibility review | Complete within project scope, 2026-12-10 | Reviewed all requirements and acceptance criteria. Tightened gesture-time sensitive-field checks, restricted local storage to trusted extension contexts, preserved snapshots when exclusion membership is unchanged, rejected integers that would silently round, and finished the fixture and acceptance checklist. Live Chrome acceptance is pending. |
| Phase 7 follow-up review | Complete within project scope, 2026-12-10 | Bounded replies from stalled pages, rejected expired capture and navigation requests in the content script, and preserved session records through transient response timeouts. Local profiles and exclusion settings now wait for trusted-context access before reads or writes. |

## Final status

All seven implementation and review phases are complete within the project scope. The automated acceptance evidence below does not establish native Chrome behavior. Run the [final manual checklist](README.md#final-manual-acceptance-checklist) before signing off on browser compatibility.

## Testing results

| Check | Result |
| --- | --- |
| Planning document review | Checked the plan against the seven required phases, five modules, privacy and storage rules, testing requirements and documentation deliverables. |
| Automated Phase 1 checks | Passed 46 assertions in a dependency-free JavaScript harness. Checked the manifest, permission list, panel resources and local fixture, then exercised worker, content and panel code against mocked Chrome and DOM APIs. Covered message validation, settings and storage clearing, simulated worker restart, tab/document isolation and invalidation, eligibility checks and built-in and custom exclusions. |
| Automated Phase 1 review checks | Passed 70 assertions. Rechecked the manifest, permissions, local fixture, worker, panel and DOM logic with mocks. Regression checks covered missing or mismatched page and frame information, expired and consumed gestures, corrupt exclusion settings, invalidation after saving exclusions, the full documented exclusion-list size, tab replacement and switching, and preserving drafts across panels. |
| Automated Phase 2 checks | Passed 107 assertions in a dependency-free JavaScript harness. Covered supported and rejected formats, all operations, insufficient operands, zero divisors, out-of-range input and results, page and field capture across tabs, built-in and custom exclusions before any value read, changed or oversized selections, concurrent adds, editing and removal, mocked clipboard writing, and clearing. Regression checks included the Phase 1 diagnostic, sender validation, permissions, document invalidation, worker recreation, and full privacy clearing. |
| Automated Phase 2 review checks | Passed 118 assertions in a dependency-free JavaScript harness using mocked Chrome and DOM APIs. Rechecked Phase 2 parsing, all operations, cross-tab session storage and capture, edit and removal, copy and copy failure, and relevant Phase 1 behavior. Added checks for oversized pastes, masked fields and text before any value is read, extreme arithmetic, corrupt storage recovery, and clearing a draft when the calculator has no stored entries. |
| Page-access troubleshooting checks | Passed 18 assertions with mocked Chrome APIs. Distinguished blocked Chrome pages, disabled or unavailable file access, a missing tab grant, and a failed document handshake. Confirmed successful connection and unchanged permissions. The reported failure has not been reproduced in a live Chrome session. |
| Automated Phase 3 checks | Passed 108 assertions across two dependency-free JavaScript runs. Covered profile and field creation, rename, switching, editing and deletion, value validation, guarded context-menu staging and assignment, draft cleanup and tab isolation, working and saved copy separation, explicit re-save, simulated worker and browser restarts, saved-name conflicts, storage validation and privacy clearing. Regression checks covered page connection and eligibility, permissions, calculator capture and arithmetic. |
| Automated Phase 3 review checks | Passed 94 assertions with mocked Chrome, storage and DOM APIs. Rechecked profile and field edits, capture and sensitive exclusions, working and saved copies, restart, calculator and diagnostic behavior, and privacy clearing. Added regressions for stale capture editors, unrelated page updates, active-only panel data, invalid active profile records, and simulated failures in both storage areas during deletion. |
| Automated Phase 4 checks | Passed 108 assertions across two dependency-free JavaScript runs. Covered matching and mismatching values, missing profiles and fields, ambiguous labels, manual comparison, leading zeros, normalization, checklist controls and counts, session lifecycle, invalidation across tabs, and sensitive exclusions. Regression checks covered calculator capture, reference staging and assignment, privacy clearing, and unchanged permissions. |
| Automated Phase 4 review checks | Passed 109 assertions with mocked Chrome, storage and DOM APIs. Covered ambiguous and oversized hints, invalid option requests, manual selection through refresh, malformed stored results, masked sources, checklist lifecycle, cross-tab invalidation, and calculator and reference capture regressions. |
| Automated Phase 5 checks | Passed 96 assertions across two dependency-free JavaScript runs. Covered supported control types, on-demand reads, changed and unpaired fields, checkpoint creation and comparison, deletion, reset, navigation, excluded fields, tab isolation, route changes, simulated worker restart, and panel behavior. Regression checks covered calculator, reference and verification capture, permissions, and full privacy clearing. |
| Automated Phase 5 review checks | Passed 80 assertions across two dependency-free JavaScript runs using mocked Chrome and DOM APIs. Rechecked checkpoint and session behavior, unavailable fields, exclusions and prior capture features. Added cases for rebuilt and duplicate choices, blank-valued options versus placeholders, hidden navigation targets, target-only metadata checks, and avoiding duplicate discovery. |
| Automated Phase 6 checks | Passed 79 assertions across two dependency-free JavaScript runs with mocked Chrome, DOM and SVG APIs. Covered long and short documents, form-field exclusion, geometry, scroll coalescing without rescans, viewed gaps, layout resets, click and keyboard navigation, tab isolation, hide and teardown, worker recreation, and prior-phase capture and storage behavior. |
| Automated Phase 6 review checks | Passed 74 assertions across two dependency-free JavaScript runs using mocked Chrome, DOM and SVG APIs. Rechecked geometry and privacy, coverage, mouse and keyboard navigation, observer cleanup, document isolation, worker restart and earlier-phase capture. Added cases for clipped elements, mutation debounce, duplicate update suppression, same-document reconnects, and a hidden side panel. |
| Final automated checks | Passed 170 assertions across two dependency-free JavaScript runs. The worker and content run passed 144 checks covering manifest resources and imports, all five modules, gesture-time and current exclusions, trusted storage access, cross-tab and document isolation, simulated worker and browser restart, local-only state, and privacy clearing. The side panel and fixture run passed 26 checks covering section navigation, mocked clipboard access, safe literal rendering, checklist and form controls, map navigation, and the fixture replacement controls. The fixture's GET submission was checked by code inspection. |
| Phase 7 follow-up automated checks | Passed 82 assertions using mocked Chrome APIs and simulated timers. Covered local storage permission denial and recovery, a stalled tab releasing the shared worker queue, expiry of delayed capture and navigation requests, preservation of page and form state after a timeout, privacy clearing with delayed teardown, and earlier-phase capture, comparison and storage regressions. |
| Manual Chrome tests | Not run. No browser session was available within the project scope. [README.md](README.md) contains the manual checks. |
| Untested scenarios | Native unpacked installation, toolbar and file URL permissions, native context-menu and clipboard behavior, native form controls and submission, real Chrome worker and browser lifecycles, and actual map rendering, layout observers and scrolling. No Chrome version is recorded because the native run was unavailable. |

## Phase 1 acceptance

| Criterion | Status |
| --- | --- |
| Load unpacked in Chrome without errors or build steps | Manifest and referenced entry points checked. Chrome load pending. |
| Open the panel, show all five pending sections and explain unsupported pages | Panel navigation and unsupported-page message verified with mocks. Chrome UI check pending. |
| Retain temporary state across a worker restart and isolate documents | Verified with mocked worker recreation, tab switching, navigation and replacement. Native Chrome lifecycle check pending. |
| Clear extension records | Verified for session records, local exclusions and the connected observer in the mocked flow. |
| Identify which text and field selections provide a trustworthy Chrome gesture | Browser check pending. Automated coverage verifies rejection of missing, mismatched, expired and consumed gesture evidence. |
| Exclude built-in and user-defined fields before data can reach storage or display | Verified in the mocked diagnostic. It uses selection positions and field metadata and stores or displays only eligibility status. Native control coverage remains pending. |

## Phase 2 acceptance

| Criterion | Status |
| --- | --- |
| Capture and collect numbers across tabs, and accept manual entry | Passed with mocked Chrome and DOM APIs. Live browser selection, focus, file URL access, and context-menu behavior remain pending. |
| Edit, remove and clear collected numbers | Passed in mocked worker and panel checks. |
| Calculate all seven operations with clear operand order | Passed automated arithmetic and panel checks. |
| Copy the displayed result on request | Passed mocked clipboard and failure checks. Native clipboard access remains pending. |
| Handle invalid, ambiguous, or empty inputs, insufficient operands, and zero divisors | Passed automated parser, arithmetic and integrated checks. |
| Reject sensitive and user-excluded fields | Passed mocked capture checks and confirmed the guarded values were unread. Native field and CSS masking behavior remain pending. |

## Phase 3 acceptance

| Criterion | Status |
| --- | --- |
| Create, rename, switch and delete profiles and show the active profile | Passed automated worker and panel checks. |
| Add, edit and remove field names and values manually | Passed automated checks, including exact string preservation and stable field IDs. |
| Assign an eligible selection to a field and reject excluded selections | Passed mocked Chrome and DOM checks, including tab isolation, stale-draft rejection, cancellation of stale edits, and confirmation that excluded values were unread. Native Chrome selection remains pending. |
| End a browser session with only explicitly saved profile copies retained | Passed with simulated session clearing and worker recreation. Native browser restart remains pending. |
| Delete saved profiles and leave them deleted | Passed with a simulated browser restart. Simulated a session write failure after local deletion and verified retry removed the working copy without restoring the saved copy. |

## Phase 4 acceptance

| Criterion | Status |
| --- | --- |
| Verify a supported selection against the active reference profile | Passed mocked webpage text and form capture, including missing profiles and rejected sensitive controls. Native Chrome capture remains pending. |
| Match only unique label or name candidates and offer manual selection | Passed automated matching and panel checks, including ambiguous, unlabeled and excessive hints. The picker preserves an unsubmitted field choice through refreshes. |
| Display expected and actual values, status, explanations and counts | Passed comparison and mocked panel checks. Leading zeros stay meaningful and the stored actual value is a snapshot. |
| Remove one item or clear a document’s checklist | Passed automated checks, including tab isolation and preservation of pending reference captures. |
| Invalidate affected results across tabs on active profile or field change | Passed automated profile switching, field editing and deletion, and assignment through the reference capture flow. |

## Phase 5 acceptance

| Criterion | Status |
| --- | --- |
| Capture supported standard controls and skip excluded sources | Passed mocked DOM checks for text and number fields, textarea, selects, checkboxes and radio groups. Native controls and exclusions remain to be checked in Chrome. |
| Compare against the initial snapshot or named checkpoint | Passed automated worker and panel checks for populated, modified, cleared and unpaired fields, rebuilt dropdowns, previous and current values, and changed-field totals. |
| Navigate to changed fields, delete checkpoints and reset | Passed mocked scrolling and panel checks, including rejecting invisible targets and avoiding value reads during navigation. Native navigation remains pending. |
| Keep independent temporary sessions and reject stale forms | Passed automated tab isolation, form replacement, route and reload invalidation, simulated restart and privacy clearing. |
| Preserve normal form values and submission | The content script uses on-demand reads and scrolling and registers no form submit listener. Actual submission with the extension enabled and disabled remains pending in Chrome. |

## Phase 6 acceptance

| Criterion | Status |
| --- | --- |
| Schematic headings, paragraphs and eligible fields in the main scroll container | Passed mocked DOM and SVG checks on a long document with form controls and exclusions. Native Chrome rendering remains pending. |
| Show and hide, navigate, and update viewport, progress, viewed and unviewed areas | Passed simulated mouse, keyboard, scroll and lifecycle checks, including a short document and a jump across an unviewed gap. |
| Refresh when layout changes without scanning the DOM on ordinary scroll | Passed mocked resize, mutation and clipping checks. Scroll updates did not trigger geometry scans or replace the viewport node. Native layout behavior remains pending. |
| Detach listeners and observers when tracking stops | Passed checks for hiding the map or panel, switching tabs, route changes and privacy clearing. Same-document reconnecting preserves the live map. Actual Chrome port lifecycle remains pending. |

## Phase 7 acceptance

| Requirement area | Automated or review evidence | Manual Chrome acceptance pending |
| --- | --- | --- |
| Unpacked MV3 extension, side panel and three context actions | Manifest resources and module paths resolved. All five sections and the three menu registrations passed mocked tests. | Open unpacked, exercise the toolbar, verify context menu actions and unsupported-page messages. |
| Calculator | Format validation, seven operations, operand order, manual and cross-tab input, edit, removal, clearing and mocked clipboard passed. | Capture native selections from webpage text and a supported input in different tabs. Paste a copied result. |
| References | Creation, rename, selection, field edits, capture assignment, explicit saves and simulated restart passed. | Verify actual menu capture and saved and temporary profile behavior after a full browser restart. |
| Verification | Exact and normalized matches, leading zeros, missing and ambiguous references, manual choice, counts, and invalidation across tabs passed. | Confirm native label or input-name evidence and manual fallback in Chrome. |
| Form Differences and Checkpoints | Supported fields, exclusions, snapshots, named and timestamped checkpoints, previous and current values, stale-field rejection, navigation and reset passed in mocks. | Check native field states and scrolling, and exercise the fixture’s same-URL field and form replacement controls. |
| Scroll Map | Long and short mock pages, geometry, click and keyboard navigation, viewed coverage, layout changes, no ordinary scroll rescans, and cleanup passed. | Verify native SVG, observer and port behavior across resize, tab switch, close and reopen. |
| Local data, minimum permissions and safe rendering | Protected values stayed unread when identifying metadata changed after right-click. Markup-like values rendered as text. Simulated trusted-context denial prevented reads and writes, and retry recovered after access became available. | Check exclusions in Chrome’s native controls and inspect storage and permissions after saving and clearing. |
| Session isolation and lifecycle | Mocked tests covered tab and document boundaries, same-document reconnect, worker recreation, browser-session clearing, recovery after a response timeout, and full privacy reset during stalled teardown. | Verify actual worker suspension and Chrome restart, and run two-tab and reload checks. |
| Read-only behavior and form submission | The content script has no form submission listener or form-value writes. The fixture uses a native local GET form, and its replacement script has no submit handler. | Submit the same fictional form values with the extension enabled and disabled and compare behavior. |

## Known issues and open decisions

- Calculator, reference and verification capture require Chrome’s selected text to match the eligible DOM selection. Capture is limited to connected main documents and rejects unclear sources, missing page URLs and selections spanning multiple text nodes. Native Chrome capture is pending verification.
- Field exclusions use exact, case-sensitive IDs and names, plus best-effort detection from field types, labels and metadata. Chrome may suppress the selection menu for some control types.
- Form comparison targets an explicitly selected standard HTML form in the main document. A rebuilt form or field receives a new identity. Scope changes without DOM or URL changes can be indistinguishable from ordinary edits.
- Scroll Map tracks the main document. It uses sampled viewport coverage and resets it when the schematic or document height changes. Nested scrollers and fixed or sticky elements are outside the map.

## Enhancement progress

Planning review completed on 2026-12-11. Reviewed the six project documents and the stable extension and fixture. [PLAN.md](PLAN.md#enhancement-phases) records the proposed file changes, storage lifetimes, Chrome limitations and regression checks.

| Work | Status | Acceptance to record |
| --- | --- | --- |
| Phase 8 · Visual Redesign and Themes | Implemented, 2026-12-11. Native Chrome checks pending. | Light, dark and system themes, saved preference, keyboard navigation, narrow and wide panel layouts, scrollable content and existing privacy controls. |
| Phase 9 · Side Panel Behaviour and State Preservation | Implemented, 2026-12-11. Native Chrome checks pending. | Native close and toolbar reopen, compatibility fallback, restoration of session data and UI choices, and cleanup across close, reopen and tab or document changes. |
| Phase 10 · Integration and Regression Testing | Complete, 2026-12-11. Manual acceptance passed per release approver. | Full original feature regression, stored-profile compatibility, privacy and native form submission, manifest and network audit, and README updates. Record automated and native Chrome results separately. |

The original native Chrome acceptance checklist remains pending. For Phase 9, check the native close API and its fallback on the Chrome versions tested, and verify Scroll Map coverage both when geometry is stable and when closing the panel changes the page layout. Release sign-off remains pending.

### Phase 8 acceptance

- Implemented the indigo and slate panel, persistent Light, Dark and System themes, a compact connection indicator, five icon buttons with labels and tooltips, a scrollable content region, and privacy settings that start collapsed. Used the existing worker and trusted local storage for the theme preference and kept existing storage record formats.
- Passed 226 assertions in a dependency-free JavaScript harness. Mocked checks covered theme defaults and validation, live system mode, rapid changes, cross-panel updates, reopening, a failed write, privacy clearing, and compatibility with pre-existing fictional reference and exclusion records. Regression checks exercised worker menu registration, connection, all five navigation buttons, all calculator operations and mocked clipboard access, verification rendering, form snapshots and checkpoints, and Scroll Map keyboard navigation and port cleanup.
- Static checks covered control bindings and labels, hidden panel behavior, the scroll layout rules, representative text and control contrast pairs, the unchanged permission list, local resource references, and the existing local form submission path.
- Native Chrome testing was unavailable within project scope. Actual narrow-width rendering, keyboard focus and tooltips, native clipboard and context menus, OS theme switching, persistence after a real Chrome restart, and native form submission remain pending. See [Phase 8 panel and theme checks](README.md#phase-8-panel-and-theme-checks).

### Phase 8 follow-up review

- Reviewed Phase 8 against REQUIREMENTS.md and section 3 of ENHANCEMENTS.md. Moved the initial saved-theme read ahead of the page and feature requests. Preserved a scrollable content area at short heights, made the navigation reflow at narrow widths without shrinking its labels, and gave the verification field picker the full available width. Removed duplicate hover selectors and fixed spacing for empty status messages and lists.
- Added a shared diagonal pattern to the Scroll Map and its Viewed legend swatch so coverage is distinguishable without relying on color alone. Kept the original navigation, geometry and session handling.
- Ran 254 automated assertions in a dependency-free JavaScript harness. The static checks covered labels, control bindings, scroll and reflow rules, contrast pairs including the map marks and hatch, and the existing permissions and local resource references. Compared the panel markup with the stable version and confirmed that all 33 original controls with IDs are still present.
- Mocked regressions covered theme startup order, rapid edits, system mode, fresh panel and storage contexts, failed saves, cross-panel updates, privacy drafts and clearing, and stored profile compatibility. The checks also exercised the five feature sections, calculator operations and clipboard calls, verification rendering, form snapshots and checkpoints, and Scroll Map progress, keyboard navigation and port cleanup.
- Native Chrome checks remain pending. In addition to the [Phase 8 manual checks](README.md#phase-8-panel-and-theme-checks), test a narrow and short or zoomed panel, tab through its controls and privacy disclosure, and inspect the Scroll Map’s coverage and matching legend in both themes. Actual layout, native keyboard focus and tooltips, OS theme integration and browser restart persistence were not verified in Chrome.

### Phase 9 acceptance

- Added a header button that calls Chrome’s native close API directly from a click with the panel window’s ID. The current manifest declares a default panel and the existing toolbar behavior opens it. The header button stays hidden when the API is unavailable. A rejected close call points users to Chrome’s native close button.
- Added two validated browser-session preferences for the last feature and calculator operation. Saves happen when the user makes a choice, through the existing worker queue. Reopening restores them with Calculator and Sum as the defaults. Existing feature records keep their storage areas and lifetimes. Scroll Map resumes on **Show map**, using the connected document’s existing coverage when the layout matches.
- Passed 300 assertions in a dependency-free JavaScript harness. Static and mocked Chrome checks covered toolbar configuration and menu registration, supported and unsupported close APIs, window targeting, rejected and duplicate close calls, choice validation and restoration, a close during a save, delayed startup reads, temporary profiles, calculator values and operations, verification, form snapshots and checkpoints, tab switching, navigation, data clearing, and a simulated browser restart.
- Passed 18 additional assertions using the real content script with mocked Chrome ports and DOM geometry. Verified same-layout coverage on reconnection, layout resets, independent document state, listener and observer cleanup, and a single active map port after replacement.
- Native Chrome tests remain pending. Actual release of panel space, toolbar reopening, behavior across Chrome versions and windows, and the native close/reopen and restart lifecycles require the [Phase 9 manual checks](README.md#phase-9-close-and-reopen-checks).

### Phase 9 follow-up review

- Reviewed native close and its fallback, the window-wide panel context, the existing toolbar configuration, and state restoration against the original requirements and Phase 9. The close handler only calls the native panel API. Verification and form data still require an active tab and confirmed document before display.
- Fixed a transient page-message failure that could delete a valid verification checklist and form session. A failed check now withholds page data while preserving the session for retry. Explicit document disconnection, navigation, tab removal or replacement, and data clearing still invalidate the corresponding records.
- Fixed **Clear stored data** in the invoking panel so it resets the visible feature and calculator operation even if a previous preference write failed and left no storage key.
- Passed 312 assertions in a dependency-free harness with mocked Chrome APIs and DOM. Rechecked toolbar and close configuration, the missing API fallback, window targeting and failure handling, restore and clear behavior, tab switching and navigation, and existing feature workflows. Added checks for a replacement worker using the same session storage, a temporarily unreachable document and successful retry, confirmed disconnection, and clearing after unsuccessful preference writes.
- Native Chrome tests were not run. [Phase 9 manual checks](README.md#phase-9-close-and-reopen-checks) still cover native panel space release and toolbar reopening, closing in one of two windows, Chrome versions with and without programmatic close, live Scroll Map behavior, and actual worker and browser restarts. To verify suspension, let the worker become idle or stop it in Chrome’s extension tooling before reopening the connected panel.

### Phase 10 integration review

Reviewed all five modules and the panel enhancements against REQUIREMENTS.md and ENHANCEMENTS.md. The review and available tests did not identify a regression requiring an application code change. No new permissions, dependencies or storage formats were introduced.

| Area | Actual evidence |
| --- | --- |
| Page Calculator | Exercised all seven operations and mocked clipboard. Routed an eligible selection through the real content script and worker and verified the captured operand. |
| Reference Profile Manager | Reused a pre-existing stored profile, created a temporary profile, captured and assigned an eligible value with leading zeros, saved explicitly, and verified that a later working edit left the saved copy intact. |
| Smart Verification Checklist | Exercised matching, normalization, leading zeros, literal rendering and status labels. Verified an actual content-script selection and checked that editing the reference invalidated its result. |
| Form Difference Checker and Checkpoints | Captured a baseline and checkpoint, compared values, navigated to a changed control, and invalidated a replaced form at the same URL. The content script and worker ran against a fictional DOM. |
| Scroll Map | Exercised progress, keyboard navigation, same-layout coverage across port reconnection, layout-change resets, and listener and observer cleanup. |
| Panel and lifecycle | Checked theme defaults, persistence and media changes in mocks, navigation and privacy controls, native close API call shape and fallback, choice restoration, tab and document isolation, simulated worker replacement and browser restart, and explicit clearing. Reviewed markup, responsive rules, focus styles and representative contrast pairs statically. |
| Privacy, security and resources | Exercised all three capture paths for fictional sensitive and excluded controls and verified that excluded values stayed unread during capture and snapshots. Audited the existing permission list, trusted local storage, local imports and resources, absence of external request paths and dynamic HTML execution, and the absence of submission hooks and field-value writes in the content script. |

**Tests run.** Passed 599 assertions in a dependency-free JavaScript harness using the extension code, mocked Chrome and DOM APIs, and fictional data. This was one combined run of the available regression checks and new integration and static checks. The local fixture’s script was parsed, and the form submission path was reviewed in source.

**Native Chrome acceptance remains pending.** Actual panel rendering and keyboard behavior, native selection and clipboard, the settings disclosure, OS theme changes, native panel space release and toolbar reopening, real worker and browser restarts, and equivalent form submission with the extension enabled and disabled still need testing. Follow the [final manual acceptance checklist](README.md#final-manual-acceptance-checklist). The enhanced release remains unsigned.

### Final release-readiness review

Release sign-off is blocked on native Chrome acceptance. The original five modules and the theme, navigation, privacy disclosure and panel state enhancements are implemented. README records the scope of main-document capture and scrolling, Chrome page and file access restrictions, unavailable selection APIs on some controls, best-effort credential detection and the native close fallback. The available review did not identify a critical functionality, privacy, security or isolation regression requiring application code changes.

Reran the integrated suite and expanded coverage for mixed standard form controls. **628 assertions passed** using the actual extension code with mocked Chrome APIs and fictional DOM data. The additional integration checks exercised number, textarea, checkbox, radio and dropdown values through the content script and worker, including compare against checkpoint, deletion and reset. The suite also checked all five modules, all three capture actions and excluded-field value reads, theme and panel state, storage lifetimes and isolation, worker replacement, map cleanup, and static markup and source constraints. The manifest and dependency footprint are unchanged.

Native Chrome was not tested in this review. The [final manual acceptance checklist](README.md#final-manual-acceptance-checklist) covers unpacked installation, real capture and clipboard handling, actual layout and keyboard use, OS theme changes, native close and toolbar reopening across windows and versions, worker and browser lifecycles, existing saved data, exclusions, and equivalent fixture submission with the extension enabled and disabled. Record the browser version, environment and result before release sign-off.

## v1.2.0 planning review

Planning completed on 2026-12-11. Reviewed AGENTS.md, REQUIREMENTS.md, ENHANCEMENTS.md, ENHANCEMENTS_V2.md, the existing PLAN.md and PROGRESS.md, and README.md. Inspected the v1.1.0 manifest, worker, content script, storage, native side panel, feature modules and fictional fixture. The [v1.2.0 implementation plan](PLAN.md#v120-implementation-plan) records the phase order, reuse points, acceptance checks and specification decisions. The [v1.1.0 release entry](#version-110-release) retains its separate acceptance record.

| Phase | Status | Evidence to record when implemented |
| --- | --- | --- |
| 11 · Remove Scroll Map | Implemented | Four modules, legacy panel choice fallback, removal of map wiring and tracking, and regressions for native panel and menus. |
| 12 · Shared Selection Engine | Implemented | Click and rectangle capture, ordered eligible results, duplicate handling, cancellation, cleanup and normal webpage interaction. |
| 13 · Calculator Improvements | Implemented | Batch number capture, operand selection and order, mixed-currency handling, compatibility with legacy entries and all existing operations. |
| 14 · Reference Profile Improvements | Implemented | Personal and Blank templates, capture candidate choice, overwrite confirmation, stale-target rejection, profile persistence and invalidation. |
| 15 · Verification Mapping and Bulk Verification | Implemented | Form detection, suggested and manual mappings, saved mapping reuse, bulk and individual checks, and the reference-aware overview. Native Chrome checks remain pending. |
| 16 · Detailed Form Differences Page | Implemented | Baseline and checkpoint rendering, changed/all filters, themes and temporary source-scoped access and expiry. |
| 17 · Quick Actions Toolbar | Implemented, native Chrome checks pending | Connected-page activation, four actions, privacy toggle, source revalidation and teardown. |
| 18 · Locate Field and New Record | Implemented, native Chrome checks pending | Read-only field highlighting, tab-scoped reset, shared calculator clearing, and next-record profile confirmation. |
| 19 · Integration and Regression Testing | Functional review complete, native Chrome acceptance pending | Fictional fixture, mocked integration and regression results, and storage and permissions audit. |

### Findings at the planning checkpoint

- The current extension still implements Scroll Map. Its viewed coverage is document-local memory, and its remembered panel section is a separate session preference. Phase 11 will remove the feature and fall back to Calculator for the old choice.
- The current calculator is shared across tabs and discards currency markers. The plan preserves that list scope, treats old markers as unspecified and discloses shared clearing in **New Record**. Page-specific records stay scoped to the invoking document. The invoking tab requires profile confirmation before its next verification, even if the page is reloaded before confirmation.
- The form reader already supplies document-local field IDs, labels and live values. Persistent mappings will use separately validated form and field descriptors. The current sensitive keyword rules include PIN, so postal aliases need an explicit privacy regression. Bulk field results will avoid consuming the existing highlight-checklist capacity.
- **Actual evidence.** Static planning review only. No application code, fixture or README changes were made. No automated application tests or native Chrome checks ran for v1.2.0. All implementation phases and browser acceptance remain pending.

### Phase 11 acceptance

Implemented on 2026-12-11. Removed the map navigation, panel markup, styles, module, message route, content port, geometry, coverage and tracking listeners and observers. The panel has four feature sections. The existing section validator falls back to Calculator for a legacy map choice and keeps valid saved sections and calculator operations. Map coverage was document-local memory, so no separate storage migration was needed.

Removed the map-specific fixture content and README checks. The local fixture still covers form and field replacement, field navigation, exclusions and standard form submission. The application manifest and permissions are unchanged.

- **Static checks.** Passed 35 assertions covering absence of map code in runtime files, four navigation targets, the retained panel control IDs, responsive grid rules, local module paths, fixture script syntax and the local GET submission markup.
- **Mocked behavior checks.** Passed 56 assertions running the extension code against mocked Chrome APIs and DOM. Covered legacy fallback, obsolete route rejection, all three context menus, all seven calculator operations, reference staging and persistence, verification, snapshots, checkpoints and field navigation, theme restoration, privacy clearing, tab and document isolation, and content connection and teardown. The previous release harness is not stored in this directory. These results come from an in-memory Phase 11 check.
- **Native Chrome checks pending.** Reload the unpacked extension and the fixture tab, then follow the [Phase 11 upgrade check](README.md#phase-11-upgrade-check). Native layout, controls, clipboard, lifecycle and form submission were not tested in this run.

### Phase 11 follow-up review

Reviewed the removal against ENHANCEMENTS_V2.md on 2026-12-11. Found no remaining map UI, modules, styles, messages, listeners, observers or coverage state in the runtime files. The guide retains one legacy value for the upgrade check. The earlier specifications, plan and progress entries retain their historical references.

The original fallback displayed Calculator but left the invalid section value in session storage. The worker now replaces an invalid saved section with Calculator on read and keeps the saved operation. A failed repair still returns the valid display fallback. Valid or missing section preferences cause no write.

- **Passed 54 static assertions.** Checked the four section bindings and default visibility, responsive rules, runtime resource paths, absence of map wiring and obsolete walkthrough, and the fictional fixture’s local submission markup. Compared the retained runtime files against the Phase 11 implementation.
- **Passed 85 mocked behavior assertions.** Exercised section fallback and repair, persisted choices, the three context menus and four features, sensitive and custom exclusions before value reads, field navigation and stale-target rejection, theme persistence and System changes, panel reopen and the native-close fallback, and session isolation and clearing.
- **Native Chrome checks pending.** Follow the [Phase 11 upgrade check](README.md#phase-11-upgrade-check). Verify actual panel layout and keyboard focus, native close and toolbar reopen, context-menu capture and clipboard, field scrolling, worker and browser restarts, and equivalent fictional form submission with the extension enabled and disabled.

### Phase 12 acceptance

Implemented on 2026-12-11. The connected main document has one engine for click and drag capture, hover highlighting, crosshair, rectangle feedback and Escape cancellation. Capture walks eligible text nodes and live standard controls, applies existing sensitive and custom exclusions, and preserves document order and repeated values at distinct sources. Temporary overlays contain only geometry. Results and active requests have no storage lifetime beyond the open ports. The worker binds each request to a connected document and permits one at a time.

The fictional fixture includes repeated nested amounts, hidden text and a link. The [console-based fixture check](README.md#phase-12-shared-selection-checks) exercises the real entry point with the current permissions and without a new pane or feature action.

- **Passed 107 worker and regression assertions.** This includes 22 new assertions for request authorization, one active selection, validated/direct result delivery, cancellation across context changes, exclusion updates and absence of stored capture data. The other 85 reran the four existing modules, menus, themes, panel, privacy, storage and session regressions.
- **Passed 38 mocked selection DOM assertions.** Covered click and drag rendering and capture, partial text and clipping, live form and choice values, repeated values, hidden and sensitive exclusions before value reads, rejected synthetic gestures, link and submit-button activation suppression, Escape during a press, navigation, connection teardown, repeat activation and limits.
- **Passed 15 static assertions.** Checked the manifest and retained features, fixture syntax and local GET path, and absence of new network, screenshot or page submit hooks.
- **Native Chrome checks pending.** Run the [Phase 12 shared selection checks](README.md#phase-12-shared-selection-checks). Real pointer and keyboard behavior, range layout and clipping, port and focus lifecycle, viewport rendering and actual form submission were not tested in Chrome.

### Phase 12 follow-up review

Reviewed the engine against ENHANCEMENTS_V2.md on 2026-12-11. Clicks now require the same target at press and release below the drag threshold. Horizontal and vertical drags have a minimum one-pixel span. Scrolling or resizing invalidates the hover outline and cancels an in-progress press so its rectangle cannot capture from a shifted viewport. A cancelled gesture guards its own trailing pointer and compatibility mouse events. Completion and cancellation remove the overlay, pending paint, and selection listeners.

Hover paints are coalesced per animation frame. Rectangle extraction skips clipped subtrees outside the selection and stops at its result budget. Closed disclosure content is excluded while its visible summary remains eligible. Extraction retains DOM order, repeated values from separate nodes and the existing sensitive-field checks before live form reads. The worker, manifest and existing feature modules required no changes.

- **Passed 110 worker and regression assertions.** Reran the existing four-feature, session and privacy coverage, and checked that an older port or a replaced source document cannot deliver results to a current selection.
- **Passed 64 mocked selection DOM assertions.** Covered click jitter, same-axis drags, scrolling before and during capture, resize during release, compatibility mouse-event suppression, unrelated pointer cancellation, cleanup and reactivation, disclosure visibility, and stopping at the candidate limit. Rechecked duplicate handling, live control values, exclusions, link and button protection and ordinary interaction after capture.
- **Passed 17 static assertions.** Checked the retained worker, manifest and feature files, script syntax, local fixture submission and absence of network or page submit hooks.
- **Native Chrome checks pending.** Follow the [Phase 12 shared selection checks](README.md#phase-12-shared-selection-checks). Verify actual overlay positioning and clipping, viewport scrolling and resize, pointer and keyboard activation, release ordering after Escape, tab navigation and panel closure, and ordinary links, buttons and fictional form submission after capture.

### Phase 13 acceptance

Implemented on 2026-12-11. Calculator’s **Select Numbers** action opens the shared selection engine. The worker validates the source and appends eligible numbers in one session update in capture order, including repeated values. The calculator skips recognizable phone numbers, dates and identifiers in number capture. Ambiguous selections still have a manual entry path.

Each entry has a checkbox. Calculations use selected operands in list order and block when explicit currency markers conflict. Entries from before this phase default to selected with unspecified currency. Edits preserve checkbox state and update the currency marker. Manual and right-click entry, all seven operations, edit, remove, clear, and copy continue through the existing calculator paths.

- **Passed 58 assertions** using the extension source, mocked Chrome APIs and DOM, and static checks. Covered numeric formats, mixed currencies, invalid and ambiguous input, duplicates and numeric form values including selected choices, an authorized capture batch, exclusions supplied to the engine, list capacity, tab-switch cancellation, legacy entries, edit/deselect/clear, all operations, mocked clipboard, reference and verification smoke checks, and the existing permissions and four panel sections.
- **Native Chrome checks pending.** Use the [calculator checks](README.md#calculator-checks) and the [shared selection checks](README.md#phase-12-shared-selection-checks). Verify real click and drag capture, styling in all three themes, keyboard checkbox use, persistence across tab switches and panel reopen, actual clipboard behavior, and sensitive-field and ordinary form interaction on the fictional fixture.

### Phase 13 follow-up review

Reviewed the calculator against ENHANCEMENTS_V2.md on 2026-12-11. Capture now preserves the Unicode minus sign and retains explicit currency labels and qualified symbols such as CA$ and US$. Dates with adjacent punctuation, numeric ranges and ambiguous space-grouped figures no longer contribute fragments. Operand help names the first and second selected entries. Copy stays unavailable while a checkbox change is being saved and the result is refreshed. **Clear numbers** also ends an active selection started by that calculator panel.

- **Passed 80 calculator, worker and static assertions.** Covered signed and regional formats, currency conflicts and normalization, ambiguous and empty capture, all seven operations, selection and operand order, zero divisors, old and updated session entries, batch limits, tab cancellation, edit, clear, guarded copy, and reference and verification smoke checks.
- **Passed 11 mocked content assertions.** Ran the actual selection script with individual and rectangle gestures. Checked a live field value, ordered duplicates, exclusion before any blocked-field value read, suppression of the capture click and overlay cleanup.
- **Native Chrome checks pending.** Follow the [calculator checks](README.md#calculator-checks). Verify click and drag placement, actual currency labels on the fixture, keyboard focus and checkbox behavior at narrow widths in all themes, clipboard contents, cancellation on clear, and persistence across tabs and panel reopen. Try the fictional sensitive and user-excluded fields and confirm ordinary form controls and local submission behave normally after capture.

### Phase 14 acceptance

Implemented on 2026-12-11. Personal Profile creates the 13 specified empty fields. Blank Profile creates an empty profile. Both use the existing editable field records, including custom fields and independent name values. Previously saved profiles keep their existing structure.

Each field has a **Capture** action using the shared selection engine. The panel previews the selected candidate and shows the current value before an overwrite. Candidates stay on the initiating port until confirmation. The worker rechecks the tab, document, active profile and target field before writing, and uses the existing temporary profile and verification invalidation path. **Save on this device** remains the explicit persistence step.

- **Passed 122 worker and regression assertions.** The 42 new assertions covered the templates, optional fields, custom fields, leading zeros, candidate choice, overwrite confirmation, stale profile and field targets, navigation, cancellation, saved-copy compatibility and verification invalidation.
- **Passed 16 mocked reference-panel assertions and 11 shared-selection regression assertions.** Checked template submission, target binding, literal preview rendering, explicit confirmation, cancel and teardown, and eligible click and rectangle capture with exclusions.
- **Native Chrome checks pending.** Follow the [reference profile checks](README.md#reference-profile-checks). Verify click and drag capture, candidate selection and keyboard focus in all themes, overwrite and cancellation across tabs or panels, fictional sensitive-field exclusions, and working versus saved copies after a real browser restart.

### Phase 14 follow-up review

Reviewed Phase 14 against ENHANCEMENTS_V2.md on 2026-12-11. Reference capture now preserves indentation and line breaks when a preformatted text node is selected in full. Candidate option numbers distinguish values with the same long prefix. Escape cancels from the side panel as well as from the page. Closing a preview returns keyboard focus to the Capture button when it is still present, with the active profile control as a fallback. The preview disables cancellation after an apply request is sent so an already committed replacement cannot appear to have been cancelled.

- **Passed 124 worker and regression assertions.** Rechecked profile templates and saved-copy compatibility, overwrite protection, stale profile, field and document rejection, preservation of whitespace and leading zeros, and verification invalidation for the changed field while an unrelated field stays matched.
- **Passed 22 mocked panel assertions and 13 mocked content assertions.** Checked candidate labels, literal previews, panel Escape and focus restoration, cancellation during selection, protection during apply, full preformatted capture, ordinary shared selection behavior, and exclusion before reads of blocked field values.
- **Native Chrome checks pending.** Follow the [reference profile checks](README.md#reference-profile-checks). Verify preformatted capture and rendering, keyboard focus and Escape in the real panel, dropdown readability in each theme, context changes across tabs and windows, sensitive-field exclusions, and persistence after a full Chrome restart.

### Phase 15 form detection and automatic mapping

Implemented sections 8.1–8.2 on 2026-12-11. Verification now lists standard HTML forms on demand, reads the selected form through the existing Form Differences readers, and displays eligible controls and their live values. The mapping panel uses normalized labels, names, IDs, and recognized autocomplete attributes. Ambiguous evidence and empty or missing references produce no automatic suggestion. Confirm, change or reject suggestions without generating a verification result.

Decisions retain only field associations and rejections in the connected tab's session. Detecting a different form replaces that tab's working mapping. Replaced fields, profile changes and changed exclusions invalidate relevant decisions. Postal context supports PIN / ZIP Code aliases, while page credentials and ambiguous PINs remain excluded. No cross-visit mapping storage, manual webpage field picker or bulk verification was added.

- **Passed 161 mocked worker and regression assertions**, including 37 new checks for on-demand detection, aliases, distinct name roles, ambiguity, empty values, value-independent suggestions, confirmation and rejection, stale field or reference choices, tab and document scope, and temporary state.
- **Passed 27 mocked content assertions, 14 mapping panel assertions, and 22 reference panel regression assertions.** Checked live control values, stable field identities, exclusions before reading blocked values, postal versus secret PIN, separate Form Differences snapshots, mapping review controls and explicit refresh. Parsed the affected JavaScript and local fixture and checked the manifest permissions.
- **Native Chrome checks pending.** Follow the [verification checks](README.md#verification-checks) on the fictional fixture. Verify label and autocomplete behavior on native controls, refreshing and replacing forms, switching tabs and profiles, keyboard focus and all three themes, and existing context menus and ordinary form submission.

### Phase 15 manual and saved mappings

Implemented sections 8.3–8.4 on 2026-12-11. Manual selection reuses the shared click and rectangle engine in a metadata-only mode for the selected form. The panel shows both sides of the association before confirmation. A reference can map to several controls. Existing row controls support changing and removing working mappings.

Explicit save stores hashed form-context and field association identifiers in trusted local storage. The form context uses the origin, exact path, and identifiable form metadata. The template contains neither customer values nor profile IDs. Explicit reuse reads the current eligible form and resolves each association against the active profile. Missing, excluded, empty, ambiguous, and unrelated targets are withheld from reuse. Deletion removes the selected form's stored template. Bulk verification and the overview were not added in this step.

- **Passed 195 worker and regression assertions**, including 34 new checks for manual target binding, confirming multiple fields against one reference, minimal saved data, cross-profile and new-document reuse, ambiguous and missing entries, stale context rejection, and deletion.
- **Passed 38 mocked content assertions and 26 mocked mapping panel assertions.** Checked metadata-only click and rectangle capture, sensitive and cross-form exclusions, duplicate-form handling, manual confirmation, and the save, reuse, unresolved and delete controls.
- **Native Chrome checks pending.** Use the [verification checks](README.md#verification-checks) to verify real pointer and keyboard behavior, saved mappings after restart, reuse across profiles and document reloads, ambiguous controls, and normal form submission. The in-memory worker harness mocked Chrome storage and the digest API.

### Phase 15 bulk verification and overview

Completed sections 8.5–8.6 on 2026-12-11. **Verify All** reads the selected form and compares confirmed fields against the active reference profile using the same exact, case and whitespace rules as highlight verification. Individual mapped fields can be checked again. The form overview shows detection and mapping coverage, expected and actual values, verification statuses, deterministic explanations, check times, and All, Mapped, Unmapped and Mismatched filters. Counts cover the detected set regardless of filter.

Results are temporary snapshots separate from the highlight checklist. Refreshing the form updates displayed current values while preserving eligible snapshots. Changing an association or its reference field invalidates the affected results. Missing, excluded and empty fields and unconfirmed suggestions cannot contribute a match. Highlight verification still uses the context menu and checklist, and now requires the user to confirm a suggested reference before comparing.

- **Passed 251 mocked worker and regression assertions.** The 50 new workflow checks covered whole-form and single-field verification, use of saved mappings with another profile, choice values, leading zeros, empty and oversized values, point-in-time results, stale data and exclusion invalidation, preserved highlight checklist state, and more than 50 mapped fields. Existing highlight tests also exercised confirmation of suggestions.
- **Passed 42 mocked mapping-panel assertions and 38 mocked content assertions.** Checked summary counts, all four filters, expected and actual values, timestamps, individual rechecks, and existing selection and exclusion behavior. Parsed the panel, worker and content scripts and the fictional fixture.
- **Native Chrome checks pending.** Follow [Verify All and form overview](README.md#verify-all-and-form-overview) and the [highlight checklist checks](README.md#highlight-verification-checklist). Verify native input and choice values, filters and keyboard focus in each theme, temporary results across tab switches and reloads, saved mapping reuse after restart, privacy exclusions, and ordinary form submission.

### Phase 15 follow-up review

Reviewed sections 8.1–8.6 of ENHANCEMENTS_V2.md on 2026-12-11. A partial form read now blocks automatic suggestions and saved mapping save or reuse. Previously reused associations also lose their verified status when a duplicate, incomplete read, or ambiguous reference prevents revalidation. A control type alone no longer suggests a reference, and conflicting semantic hints remain ambiguous even when one corresponding reference is missing.

Eligible controls with unreadable values remain in the overview and produce **Not verified** when checked. Changes to a form's label, method, or effective action invalidate its working identity. Choice definitions participate in field identity, so a changed label or reassigned option code cannot silently inherit an older mapping. The current selection still uses the existing DOM value reader. Existing saved choice-field associations may require confirmation and re-saving under the stricter identity.

- **Passed 267 worker and regression assertions**, including 16 new checks for incomplete reads, duplicate controls after saved reuse, unreadable values, and conflicting field hints. Reran manual mapping, saved-template reuse, bulk and individual verification, profile invalidation, and tab and document boundary checks.
- **Passed 47 mocked content assertions and 42 mocked mapping-panel assertions.** Content coverage includes latest choice values, choice definition changes, form identity changes, and detection without reading excluded values. Panel coverage includes review controls, counts, all four filters, and point-in-time expected and actual values.
- **Native Chrome checks pending.** Follow the [verification checks](README.md#verification-checks) for pointer and keyboard behavior, theme and narrow-panel layout, new duplicates and choice changes, browser restart and saved-mapping lifecycle, and ordinary form submission. Detection remains bounded and limited to connected main-document standard controls. Saved templates ignore URL queries and fragments, so forms that differ only there and expose identical form and field metadata cannot be distinguished.

### Phase 16 acceptance

Implemented on 2026-12-11. **Open Detailed Comparison** opens an extension-owned tab for the displayed initial or checkpoint comparison. It reuses the existing field pairing and classification to show previous and current values in two columns, with changed-field emphasis, a summary, and changed/all filters. The detailed tab shares the side panel's Light, Dark, and System colors.

The URL has only an opaque identifier. A session-only binding ties the opening tab to the source tab, document, and comparison revision. The worker reads the existing snapshots when authorized, so no additional copy of captured form values is stored. New comparisons, reset, checkpoint deletion, and source navigation expire old views. Same-document form replacement is checked on access and when the detailed tab regains focus.

- **Passed 296 mocked worker and regression assertions**, including 29 new checks for baseline and checkpoint access, changed and unchanged rows, legacy comparison records, source and viewer identity, stale links, rejection of webpage and subframe senders, retry after a timeout, and invalidation.
- **Passed 19 mocked detailed-page and static assertions.** Checked literal rendering, previous/current layout bindings, filters, summary, theme changes, expiry cleanup, and unchanged permissions.
- **Native Chrome checks pending.** Follow the [detailed comparison checks](README.md#detailed-comparison) for actual tab creation, theme and narrow-width rendering, copied links, source lifecycle and restart, exclusions, and native form submission.

### Phase 16 follow-up review

Reviewed the detailed comparison against ENHANCEMENTS_V2.md on 2026-12-11. The worker now checks the stored comparison revision before contacting the source, so a replaced comparison expires even if the source page is stalled. Navigating away in the viewer tab removes its binding. Reloading the same authorized viewer keeps the binding while the source comparison is current.

The detail renderer uses one set of paired rows for both filters. Unrelated checkpoint additions or deletions do not redraw an unchanged comparison. Populated fields highlight the current value, cleared fields highlight the previous value, and the columns stack in very narrow windows. The side panel uses the same field alignment and change rules as before.

- **Passed 304 worker and regression assertions**, including eight new checks for duplicate-label alignment, long values, unpaired fields, accurate change counts, stale revisions with an unavailable source, and viewer reload and navigation.
- **Passed 24 mocked detailed-page and static assertions.** Checked both filters, literal values, changed-cell emphasis, responsive CSS, theme behavior and expiry cleanup.
- **Native Chrome checks pending.** Use the [detailed comparison checks](README.md#detailed-comparison) to verify actual tab and URL behavior, keyboard use, themes, long multiline text and narrow layouts, source and viewer lifecycle, and ordinary form submission. Same-document form replacement is checked on access or focus.

### Phase 17 acceptance

Implemented on 2026-12-11. The Quick Actions Toolbar appears after a trusted native selection gesture on an explicitly connected page. Its four icon buttons use a closed shadow root. The worker revalidates the connected tab and document and supplies the latest field exclusions before the content script rechecks the selected value. Calculator, References and Verification reuse the existing right-click processing. Clipboard writes happen in the source document, and only a success or failure status goes to the worker.

The Privacy settings checkbox persists across browser sessions and updates connected pages. Clearing stored data restores the default on setting and disconnects pages. The toolbar dismisses on selection clearing, Escape, action completion, page context changes and shared selection activation. Existing right-click actions remain available with the toolbar disabled, and the manifest permissions are unchanged.

- **Passed 96 mocked Quick Actions assertions.** The 38 worker checks covered explicit connection, sender and document scope, action routing, current exclusions and preference persistence. The 49 content checks covered trusted gestures, single-use requests, native range and field offsets, controls-only rendering, placement, selection preservation in the mock, deferred rendering, clipboard responses, exclusions, and dismissal. The nine panel checks covered the setting and clipboard feedback.
- **Passed 417 existing regression assertions** across the worker, content, mapping panel and detailed comparison suites. Parsed all 10 JavaScript files and the Manifest V3 manifest.
- **Native Chrome checks pending.** Follow the [Quick Actions checks](README.md#quick-actions-checks) for native pointer and keyboard selection, viewport and toolbar styling, clipboard access and paste, selection and listener teardown, and the right-click and submission fallbacks. The implementation supports single-node webpage selections and text fields Chrome exposes through native selection offsets. Clipboard availability depends on the document and Chrome.

### Phase 17 follow-up review

Reviewed on 2026-12-11. The worker now enables Quick Actions after storing the connection for the exact document. Same-document URL changes close the toolbar and clear its page listeners. Each dismissed toolbar also drops its button handlers. A pointer selection can use the gesture's starting element if the mouse is released outside it. Unpaired and canceled gestures and gestures during rectangular selection cannot queue a toolbar. Stale selections and detached toolbars let Tab continue normally.

Placement uses the visible portion of the selection and the space on either side. The toolbar is removed if it cannot fit inside the viewport. Shadow styling suppresses webpage-generated content on the host. Calculator, References and Verification still use the native menu processing. Copy still writes from the source document, and the toolbar DOM contains only action controls.

- **Passed 130 mocked Quick Actions assertions** across the worker (46), content script (75) and side panel (9). The added checks covered failed connection writes, disabled reconnects, pointer pairing and cancellation, drag endpoints, stale focus, viewport bounds, sensitive labels and masked ancestors, rectangle teardown, detached buttons, and same-document navigation.
- **Passed 417 existing regression assertions.** The worker, content, mapping panel, and detailed comparison suites passed. Parsed all 10 JavaScript files, the fixture script, and the Manifest V3 manifest. The extension permissions are unchanged.
- **Native Chrome checks pending.** Use the [Quick Actions checks](README.md#quick-actions-checks) for native pointer and keyboard selection preservation, zoom and viewport edges, page styling, clipboard paste, navigation and teardown, and ordinary links and form submission. Native webpage selection remains limited to a single text node, and supported fields must expose selection offsets.

### Phase 18 acceptance

Implemented on 2026-12-11. **Locate Field** reuses the form navigation request from mapped verification and both comparison views. The source document rechecks the field identifier, form, visibility and exclusions before scrolling. A pointer-transparent outline follows the field briefly and is removed automatically. Detailed comparisons use the existing viewer binding and bring the source tab forward on success.

**New Record** confirms the invoking tab and document before atomically clearing the shared calculator and this tab’s checklist, mappings, snapshots, checkpoints, comparison bindings and draft. It cancels that tab’s pending selections. Profiles, saves, verification preferences and other tabs’ working records retain their existing lifetimes. A browser-session record marker requires explicit confirmation of the active profile before individual, native-menu, Quick Actions or bulk verification. Navigation and worker restart retain the gate; changing profiles invalidates confirmation.

- **Passed 67 new mocked assertions.** The worker covered locate authorization, source activation, reset and stale-request isolation, detail expiry, profile confirmation and retention. Content tests covered scroll and positioning, timer cleanup, selection teardown and exclusions without reading values. Panel tests covered reset cancellation and confirmation and the detailed locate request.
- **Passed 547 existing regression assertions** across the Quick Actions, worker, content, mapping-panel and detailed-page suites. Parsed all 10 JavaScript files, the fixture script and manifest. Chrome permissions are unchanged.
- **Native Chrome checks pending.** Follow the [workflow checks](README.md#workflow-checks) for field highlighting without focus or value changes, source-tab activation, comparisons after field replacement, clipboard and right-click verification gating, and two-tab reset and form submission.

### Phase 18 follow-up review

Reviewed on 2026-12-11. Locate Field now removes its outline and listeners when the target is hidden, reparented, or removed. The temporary observer is limited to the target and its ancestors and disconnects with the outline. If the field disappears during scrolling, the locator reports it unavailable. The outline cannot receive focus or pointer input.

New Record now clears the invoking panel’s unsubmitted calculator input while preserving the chosen operation. A document must acknowledge the reset before its stored data is cleared. Profile confirmation and its status update are saved together. Chrome tab replacement carries forward the verification gate while leaving old document data behind. Form Differences reset still affects only the comparison session.

- **Passed 27 new mocked assertions** covering disappearing fields and outline cleanup, calculator editor reset, a missing reset acknowledgment, Form Differences reset, and verification gating across tab replacement.
- **Passed 614 existing mocked regression assertions**, including all 67 Phase 18 acceptance checks. Parsed all 10 JavaScript files, the fixture script, and the Manifest V3 manifest. Extension permissions are unchanged.
- **Native Chrome checks pending.** Use the [workflow checks](README.md#workflow-checks) for live outline placement and cleanup, focus and submission behavior, detailed-view source activation, and profile confirmation and reset across two tabs and a reload.

### Phase 19 integration review

Reviewed the four-module build against ENHANCEMENTS_V2.md on 2026-12-11. The native selection menu and Quick Actions now share the same eligibility check. Native capture rechecks the field or text when an action is requested and rejects hidden and extension-owned sources. Sensitive-field checks now recognize a masked ancestor even when the field overrides its inherited CSS mask. This applies to selections, form detection, snapshots, and locating fields. The original Form Differences behavior for ordinary, visually hidden standard controls is preserved.

The fictional fixture now includes repeatable controls for hiding a mapped field, adding and removing a duplicate, and preparing populated, cleared, and modified comparison values. It also includes multiple reference candidates, a hidden input, and a masked ancestor case. The fixture retains its native local GET submission and same-URL field and form replacement controls.

**Executed checks**

| Area | Result |
| --- | --- |
| Existing functional regression suites | **641 assertions passed.** Covered all four modules, shared click and rectangle capture, calculator operations and deselection, profile templates and capture, mapping and reuse, bulk verification, detailed comparison, Quick Actions, Locate Field, and New Record. |
| Phase 19 mocked integration checks | **28 assertions passed.** Covered native and Quick Actions eligibility, masks across capture and form-read paths, full storage clearing after workflow resets, and side panel close and theme behavior. |
| Phase 19 fixture and static checks | **18 assertions passed.** Executed fixture button handlers against mocked DOM elements and audited the four feature sections, manifest permissions, submission markup, and absence of Scroll Map runtime code, external network calls, or added dependencies. |
| Syntax | All 10 JavaScript files, the local fixture script, and the Manifest V3 manifest parsed. |

**Pending native Chrome acceptance.** No browser-based tests ran in this review. Run the [final manual acceptance checklist](README.md#final-manual-acceptance-checklist) to verify native selection and clipboard behavior, Light/Dark/System and panel close/reopen, worker suspension and full browser restart, cross-tab reset and isolation, and normal form submission. Record the Chrome version, URL scheme and observed results. The manifest remains at v1.1.0 pending v1.2.0 acceptance.

### Phase 19 security, privacy and performance review

Reviewed on 2026-12-11. The shared field exclusion check now recognizes explicit credential captions on enclosing fieldsets. For example, the fictional one-time-code inputs in the fixture are excluded even though their own names and labels describe only individual digits. Native menus, Quick Actions, shared selection and form reads all use that policy. Quick Actions also rejects invalid tab IDs and non-string document IDs at the worker boundary.

Manual mapping rectangles now inspect the selected form’s eligible controls directly and compute each selected source’s metadata once. Locating a manually confirmed field stops at the matching control. Locating a reused mapping still checks all eligible controls for duplicate saved locators. Template context detection stops when it finds another form with the same context. These changes reduce repeated DOM work; no native timing benchmark was run.

The review covered extension-owned text rendering, Quick Actions’ controls-only DOM, trusted local storage, saved mapping identifiers, temporary comparison authorization, stale verification results and ambiguous suggestions, New Record scope, and listener teardown. No background polling, external requests, dependencies, or browser permissions were added.

- **Passed 15 new mocked assertions** for grouped credential exclusion, checks before reading values, document and tab sender validation, and scoped mapping scans.
- **Passed 687 existing regression, mocked integration, fixture and static assertions.** Parsed all 10 JavaScript files, the fixture script, and the Manifest V3 manifest.
- **Known limits.** Sensitive-field identification remains best-effort. Ordinary webpage text or custom controls can carry sensitive information without identifying metadata. Changing exclusions blocks future capture but does not erase past calculator entries, checklist history, or saved profiles. Saved mapping digests are local identifiers, not an anonymization mechanism.
- **Native Chrome checks pending.** Test the fixture’s one-time-code group through all capture paths, then check selection cancellation and form submission, document and tab isolation, clipboard behavior, and persistence across worker suspension and browser restart. Follow the [manual acceptance checklist](README.md#final-manual-acceptance-checklist).

## v1.2.0 final release-readiness review

Reviewed on 2026-12-11. **Release approval is pending mandatory native Chrome acceptance.** The current build implements the v1.2.0 feature set. The final source, storage, and mocked behavior review identified no new release-blocking defect. No application code changed during this final review. The manifest still declares v1.1.0, and the earlier v1.1.0 approval remains separate.

ENHANCEMENTS_V2.md supersedes the original Scroll Map requirement and the corresponding five-section navigation. The runtime contains no Scroll Map module, interface, messages, permissions, listeners, or fixture controls. Historical notes and the obsolete-navigation compatibility check remain.

### Acceptance matrix

| ENHANCEMENTS_V2.md §15 criterion | Evidence and remaining verification |
| --- | --- |
| Scroll Map fully removed | Source and manifest audit passed. Mocked legacy navigation falls back to Calculator and preserves the operation. Confirm the four sections after a native upgrade. |
| Click and rectangular selection | Shared engine covers pointer gestures, live values, cancellation and teardown in mocks. Verify native pointer behavior, clipping, and ordinary page actions in Chrome. |
| Multiple calculator values and deselection | Capture parsing, repeat handling, inclusion, operand order and all seven operations passed mocked checks. Verify actual capture, editing and clipboard paste. |
| Personal and Blank Profile templates | Template fields, empty defaults, optional fields, custom fields and compatibility passed mocked checks. Exercise both templates in Chrome. |
| Reference values populated from the page | Mocked checks cover click and rectangle capture, candidate choice, replacement confirmation and literal leading zeros. Verify selection and overwrite confirmation in Chrome. |
| Suggested and manual mappings | Mocked checks cover normalized label suggestions, ambiguity, explicit confirmation and metadata-only selection. Verify the mapping workflow on the fixture. |
| Confirmed mappings saved and reused | Mocked checks cover minimal identifiers, scoped reuse, cross-profile reuse, duplicate targets and deletion. Verify persistence and reuse across a Chrome restart. |
| Verify All | Mocked checks cover current values, confirmed associations, missing and empty values, and reference confirmation on a new record. Verify the live form workflow in Chrome. |
| Mapping coverage and outcomes | Mocked checks cover expected and actual values, outcome counts, explanations and filters. Verify legibility and updates in the native panel. |
| Dedicated Form Differences page | Mocked checks cover side-by-side comparison, checkpoints, changed/all views, source binding and expiry. Verify native tab creation, responsive layout and invalidation after source changes. |
| Quick Actions Toolbar | Mocked checks cover explicit connection, exclusions, isolated controls, action routing, viewport placement and teardown. Verify native selection preservation, clipboard, and placement at zoomed edges. |
| Locate Field | Mocked checks cover source identity, missing fields, scrolling, outline cleanup and activation of the source tab from the detailed view. Verify on live controls without changing focus or values. |
| New Record | Mocked checks cover confirmation, shared calculator clearing, tab-specific resets, retained settings and saves, and the active-profile gate across navigation. Verify in two Chrome tabs and after a worker restart. |
| Remaining original functionality | Reviewed Calculator, References, the highlight checklist, Form Differences, native menus, exclusions, and existing storage behavior. Mocked regressions passed. Verify normal form submission with the extension enabled and disabled. |
| Existing themes and side panel | Mocked checks cover theme settings, panel close behavior and restoration. Verify Light, Dark and System rendering, keyboard and panel resizing, native closure and reopening, and the fallback. |
| Local, read-only and efficient processing | Source audit found unchanged permissions, no external requests or dependencies, and no page-value writes or submission hooks in the runtime. Capture work is scoped and bounded. Native non-interference and responsiveness are still to be observed. |
| Required acceptance tests complete | **Pending.** No native Chrome acceptance test ran for this review. The prior approval was for v1.1.0. |

### Executed tests and known limitations

- **Passed 711 assertions** in this review, including 701 rerun mocked regression, integration, fixture and static assertions and 10 compatibility assertions with representative earlier storage records. All 10 JavaScript files, the fixture script, and the Manifest V3 manifest parsed successfully. The compatibility checks are simulations of stored records.
- Sensitive detection is best-effort. Capture is scoped to connected main documents and has size and visibility limits. Native highlights for the context menu and Quick Actions are limited to one text node, and clipboard behavior depends on Chrome and the document. Saved mapping reuse requires unique, stable context and field identifiers.
- The next gate is the [native Chrome acceptance checklist](README.md#final-manual-acceptance-checklist). Record the browser versions, URL schemes, upgrade and persistence behavior, native selection and submission results, and any defects. Keep release approval and the version bump pending until the mandatory checks pass.

## v1.4.0 planning review

Planning only. Reviewed the requirements and the v1.3.0 source. See the [v1.4.0 implementation plan](PLAN.md#v140-implementation-plan) for phase scope, files, acceptance and test cases.

| Phase | Status | Finding and next check |
| --- | --- | --- |
| AI-01 · Canonical schema, templates and rounded boxes | Planned | Profile storage currently retains field IDs, labels and values. Saved mappings use normalized target label hashes. Check additive storage and versioned lookup against earlier records, including label renames and ambiguous legacy identities. |
| AI-02 · Sanitized structure, Gemini stream and verification suggestions | Planned | Current detection reads live values and includes local locator metadata. Add a distinct metadata-only read and run the optional stream in the panel outside the worker queue. Verify outbound payloads, retries, cancellation and context rejection with mocks. |
| AI-03 · Local profile population and integration | Planned | Verification mapping assumes a nonempty expected value. Reuse association logic for empty import targets while keeping verification rules intact. Check fresh local review, overwrite confirmation, batch invalidation and v1.3.0 comparison and copy regressions. |

Source and documentation review completed. Application implementation, automated behavior tests and native Chrome acceptance are pending. No live Gemini requests were made. The release and manifest version bump remain pending.

### AI-01 implementation and checks

- Implemented the immutable canonical fields, stable custom keys, local template management, and empty profile creation from copied definitions. Legacy profiles load without a migration. Versioned saved targets use canonical or template field identity where available, and prior target hashes still resolve through the legacy lookup. Ambiguous reuse remains unresolved. The shared selection boundary and Locate Field marker use a 6 px radius.
- **Automated:** 124 checks passed in a dependency-free V8 harness, including syntax checks for all 11 runtime JavaScript files and mocked Chrome storage, mapping and template editor behavior. Covered default and customized templates, profile and key preservation, persistence and clearing, older and newer saved mappings, duplicate and missing identities, invalidation, literal leading zeros, detailed checkpoint comparison, and pre-submission copy. Verified the manifest retains the v1.3.0 version and existing permissions.
- **Native Chrome:** Pending. Use the [AI-01 acceptance checks](README.md#ai-01-acceptance-checks) for real pointer behavior, supported Chrome versions, profile persistence across restart, and the template manager in all themes. The mock editor checks exercise control behavior without measuring layout. AI-02 and AI-03 remain planned.

### AI-01 follow-up review

- Fixed legacy mapping reuse for renamed built-in fields. The legacy lookup uses the built-in identity for fields that have one, so a renamed State cannot inherit a saved City mapping. Legacy inference also detects camel-case aliases that make identity ambiguous. New mappings for custom fields added directly to a profile bind to the field's ID, while template custom mappings reuse shared field lineage and older label hashes remain readable.
- Added default semantic descriptions where they help distinguish related fields. Moved custom field entry into the template manager and wired its unsaved draft to the existing Clear stored data action. Existing profile and template storage remain separate.
- **Executed:** 194 syntax, storage, editor, mapping and worker regression checks passed with fictional data and mocked Chrome APIs. Included Calculator, reference capture, local Verification, saved mappings, checkpoint comparison, Quick Actions, New Record, pre-submission copy, theme persistence and remembered panel section. A separate 21 mocked content-script checks passed for rounded hover/drag/Locate Field overlays, 150 ms hover easing, reduced motion, rectangular capture bounds, sensitive-field exclusion, cleanup, and unchanged host field styling and values.
- **Pending native Chrome:** Run the [AI-01 acceptance checks](README.md#ai-01-acceptance-checks) for real panel layout, focus, pointer events, theme rendering, browser restart, and unpacked profile/mapping upgrade behavior. The manifest version and permissions remain unchanged. AI-02 remains planned.

### AI-02 implementation and checks

- Added a structure-only form route that uses the existing eligibility and identity checks before collecting explicit labels, field groups, control kinds, required flags and order. AI request preparation projects only allowlisted vocabulary and structural fields to opaque source and target IDs. Saved, deterministic and confirmed mappings retain priority. Gemini suggestions can be accepted, rejected or corrected through Verification after the worker rechecks the bound context.
- Added an **AI Response** section with the exact metadata preview, explicit Send, session-only API configuration, attempt output, cancel, and validated response review and copy. The provider stream runs in the originating panel and uses a per-context browser lock to prevent duplicate requests without holding the worker queue. The optional host grant applies only to Gemini. The live manifest version and minimum Chrome version are unchanged.
- **Executed:** 324 dependency-free syntax, storage, service, integration and panel checks using mocked Chrome and mocked Gemini SSE, plus 27 mocked content-script checks. Included privacy canaries and no live-value getter reads on the structure route, fragmented UTF-8 and SSE records, incremental candidate text without thought parts, output schema rejection, successful retry and four-attempt exhaustion, cancellation, timeouts, permission denial and revocation, stale context, and reviewed suggestions that do not overwrite confirmed mappings. The regression suite also exercised the existing local workflow, including verification, selection, templates, Calculator, New Record, comparisons and pre-submission copies.
- **Pending native Chrome:** Follow the [AI-02 checks with a mock](README.md#ai-02-native-chrome-checks-with-a-mock) for actual permission prompts, panel lifecycle and rendering, browser stream handling, and local workflow acceptance. No live Gemini API requests ran. AI-03 remains planned.

### AI-02 follow-up review

- Updated SSE framing to process incoming chunks without repeatedly scanning an unfinished line. Added handling for named error events, invalid UTF-8 and safety-blocked frames, and prevented early retries when Gemini requests a longer rate-limit wait. Streamed text updates one text node per attempt. Attempt numbers stay visible on rejected and completed attempts, and copying remains limited to validated JSON.
- AI confirmation and rejection now recheck the reviewed scope against the same local form snapshot used for the decision. A change to the form structure can invalidate a suggestion even when the field ID remains the same. The metadata preview still reads no live values. Deterministic, manual and saved mapping workflows retain priority, and verifying values remains local.
- **Executed:** 361 syntax, service, worker, mapping and panel checks plus 30 content-script checks with fictional data and mocked browser APIs and Gemini streams. Covered split UTF-8 and SSE delimiters, coalesced records, incremental fragments and completion from one stream, thought and blocked text exclusion, provider errors, retry ceilings and rate-limit advice, cancellation and timeouts, stale confirmation, and validated-only copy. A Calculator worker action completed while the mocked Gemini stream was still open.
- **Pending native Chrome:** Run the [AI-02 checks with a mock](README.md#ai-02-native-chrome-checks-with-a-mock) to verify real UI rendering, permission prompts, browser streams and panel lifecycle. No live Gemini requests ran. AI-03 remains planned.

### AI-02 privacy and security review

- Traced the single Gemini connection from a trusted **Send reviewed metadata** click to the fixed REST endpoint. The prompt uses the same serialized metadata shown in the preview, and retries reuse it with fixed validation feedback. The extension-page connection policy permits only Gemini. Requests omit cookies and referrers, avoid the browser cache, and disallow redirects. Expanded credential-field exclusions before capture to cover recognizable API keys, session and access tokens, client secrets, and passkeys.
- Recheck effective host permission, current session configuration and mapping context before sending or retrying, and again before accepting a result. Settings updates, key removal and Clear stored data share a short lock so a concurrent settings save cannot restore a removed key. Model output is rendered as text. A response echoing the session key is rejected, including a key split across stream fragments or escaped in a JSON reason. Suggestions remain unconfirmed and scope-checked; verification stays local.
- **Executed:** 441 syntax, service, worker, mapping and panel checks plus 36 content-script checks using mocked browser APIs and Gemini streams. Captured outbound bodies with fictional personal information, injection instructions, URLs, raw identifiers, stored values, credentials, HTML, choice codes and file canaries. Checked exact preview equality on retry, synthetic-click rejection, permission denial and revocation, key removal, unsafe response rejection, stale mapping refusal after navigation, profile changes, template edits and New Record, and local Calculator responsiveness during a pending stream.
- **Pending native Chrome:** Actual permission prompts, extension-page connection enforcement, browser session lifecycle and panel cancellation remain to be checked. No live Gemini requests ran. The filter limits disclosure but cannot guarantee anonymity, and trusted browser session storage is not a secure vault. See [Permissions and privacy](README.md#permissions-and-privacy).

### AI-03 implementation and checks

- Added **References → Import from Form** for an existing profile or a new profile from a template. Confirmed, saved, deterministic and optional AI suggestions share the existing mapping logic. The shared AI Response tab identifies the reference profile task; it continues to send only reviewed metadata.
- The review reads accompanying values locally for associated, eligible fields. Applying requires a unique source for each selected target and explicit consent for overwrites. Changed source values refresh the review and clear previous selection and consent. Selected changes use one working-profile write and invalidate affected verification across tabs. Import can update a chosen nonactive profile without switching the active profile. Existing saved copies remain intact until explicitly saved again.
- **Executed:** 523 syntax, service, worker, import and panel checks plus 43 content-script checks with fictional data and mocked browser APIs and Gemini streams. Covered empty targets, confirmed and saved mappings, custom templates, field selection and duplicates, whitespace and leading zeros, choice values, overwrite consent, stale values and contexts, profile persistence rules, cross-tab verification invalidation, selected-only value reads, and the existing AI-01 and AI-02 regressions.
- **Pending native Chrome:** Run the [AI-03 acceptance checks](README.md#ai-03-native-chrome-checks), including panel layout and keyboard use, real DOM changes, local comparison and copy, and the AI mock in the extension panel. No live Gemini requests ran. The manifest version and permissions are unchanged; the release gate remains pending.

### AI-03 follow-up review

- Bound import previews to the source tab, document, form, record and working reference revision. Switching profiles and switching back cannot revive an old review. The worker reuses the shared mapping snapshot to recheck the selected values just before the single session write. A late value edit or same-document form replacement leaves the batch unapplied.
- Bound the panel's form selection to its originating tab and prevented a delayed value preview from replacing the review after an AI suggestion changes a mapping. Applying requires a trusted UI click. The first working write for a restored saved profile now preserves New Record confirmation when the active profile stays the same.
- **Executed:** 575 syntax, service, worker, import and panel checks plus 43 content-script checks using fictional data and mocked browser APIs and Gemini streams. Checked import request bodies for form and reference values, valid AI suggestions without automatic writes, stale review and AI rejection, overwrite consent, duplicate targets, failed batch writes, cross-tab verification invalidation, and direct reference capture through its preview and apply port. Existing local workflow regression checks also passed.
- **Pending native Chrome:** Run the [AI-03 acceptance checks](README.md#ai-03-native-chrome-checks) for real form replacements and edits, permission and panel behavior, keyboard review, restart persistence, direct capture and the existing comparison and copy workflows. No live Gemini requests ran. The manifest version and permissions remain unchanged.

## v1.4.0 final integration review

Reviewed AI-01, AI-02 and AI-03 together against the requirements and enhancement documents. Both suggestion workflows now bind their context to the working reference revision and record. Switching profiles away and back or starting a new record cannot revive a Verification suggestion. The shared service now parses and validates the exact displayed metadata text and inserts it directly into the prompt. Both workflows still use one streaming implementation in `ai-service.js`.

| Area | Executed evidence |
| --- | --- |
| Templates and compatibility | Mocked checks covered immutable canonical fields, stable custom keys, renamed labels, legacy and canonical saved mapping reuse, existing stored profiles, reusable templates and temporary versus saved working copies. |
| Optional AI and privacy | Mocked fetch bodies matched the reviewed metadata on initial requests and retries. Tests covered private-value and credential canaries, fixed Gemini origin, permission and key lifecycle, malformed responses, incremental SSE framing, thought filtering, validation, retry ceiling, cancellation, timeouts and stale task rejection. The source audit found one network path in `ai-service.js`, no broader permissions beyond the optional Gemini origin, and no AI request on feature navigation or reopen. |
| Mapping and import | Exercised manual picking, deterministic and saved mapping, individually confirmed AI suggestions, local Verify All and selected-only import reads. Covered duplicates, overwrite consent, late value or form changes, record/profile isolation, failed batch writes, temporary profile behavior and verification invalidation across tabs. |
| Local features and panel | Exercised Calculator operations, click and rectangular selection, rounded indicators, sensitive exclusions, individual Reference capture, Quick Actions, Locate Field, New Record, snapshots, checkpoint comparisons, detailed view opening and expiry, pre-submission copy, all three themes and panel close/reopen state with mocks. The fixture still uses its own local GET submission; the content script has no submission handler. Added fixture buttons to replace the AI and import forms at the same URL. |

**Executed:** 676 mocked service, worker, UI, compatibility, fixture and static checks plus 43 mocked content-script checks. No native Chrome tests or live Gemini requests ran for this review.

**Release gate:** [Native Chrome acceptance](README.md#v140-release-acceptance) remains pending. Confirm the unpacked upgrade, native storage and permission lifecycle, panel accessibility and layout, real pointer/clipboard behavior, actual fixture submission, and same-URL form replacement with the mocked stream. Capture remains limited to supported controls in the connected main document. Metadata filtering is conservative and does not guarantee anonymity. A session-only key remains a browser-held credential. The manifest remains at v1.3.0.

## v1.4.0 final privacy and security audit

- Traced the connected main document through structure-only field detection, local scope checks and metadata projection. The service validates the exact preview against an allowlist of properties and values. Gemini receives opaque field IDs, bounded structure and fixed vocabulary. Raw form/reference values, profile names, page URLs, DOM identifiers, selectors, file contents and dropdown choices are excluded from the request. Retry attempts reuse the same preview and may add only fixed validation feedback.
- Serialized credential checks with request dispatch under the existing settings lock. The lock releases as soon as fetch starts, leaving key removal, cancellation and local operations available during the stream. The last dispatch checks include current optional host access. The Gemini key is in trusted session storage and in the request authentication header. The fixed endpoint, extension CSP and fetch settings constrain the network path and suppress redirects, ambient credentials, referrers and caching.
- The service terminates streams containing non-model candidate content and withholds literal or JSON-escaped credentials across fragments. The panel discards partial output after a safety block, permission loss or cancellation. Copying the validated result requires a trusted click. The panel displays unvalidated fragments as plain text, and the service checks IDs, coverage and conflicts before suggestions reach local review.
- Confirmed mappings are recorded locally. Import rereads selected values, checks source and target scope and overwrite consent, and applies one temporary-profile batch. Verify All compares local values deterministically. Neither workflow writes to webpage controls or submits the form. Context and storage checks reject stale responses after navigation, profile or template changes and New Record.

**Executed:** 704 mocked service, worker, UI, compatibility, fixture and static checks plus 43 mocked content-script checks. The audit added coverage for fragmented, escaped credential echoes, untrusted copy events, blocked partial output, permission revocation near dispatch, the credential removal race, cancellation before dispatch and retry invalidation. No native Chrome tests or live Gemini requests ran.

**Release gate:** No further code-level release blocker was identified in the exercised paths. [Native Chrome acceptance](README.md#v140-release-acceptance) remains required, including trusted session storage, real permission revocation, stream abort, navigation isolation and clipboard behavior. Fixed terms and form structure can still disclose sensitive context. A client-held key remains available to privileged browser tooling, and key removal cannot retract a request already sent. The manifest remains at v1.3.0.

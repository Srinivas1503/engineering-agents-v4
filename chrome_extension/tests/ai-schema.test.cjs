// Run with Node: node tests/ai-schema.test.cjs
// All data is fictional. Every Gemini response and timer is mocked.
async function runSchemaTests(serviceSource, referenceSchemaSource, readmeSource) {
  let checks = 0;
  function assert(condition, message) {
    if (!condition) throw new Error(message);
    checks++;
  }
  class MockAbortController {
    constructor() {
      this.listeners = new Set();
      this.signal = { aborted: false, addEventListener: (_type, listener) => this.listeners.add(listener),
        removeEventListener: (_type, listener) => this.listeners.delete(listener) };
    }
    abort() {
      if (this.signal.aborted) return;
      this.signal.aborted = true;
      for (const listener of [...this.listeners]) listener();
      this.listeners.clear();
    }
  }
  class MockHeaders {
    constructor(values = {}) { this.values = new Map(Object.entries(values).map(([name, value]) => [name.toLowerCase(), value])); }
    get(name) { return this.values.get(name.toLowerCase()) ?? null; }
  }
  // The wire fixtures use ASCII JSON, escaping non-ASCII code points. A native
  // decoder is used when available; the V8 harness can also run without one.
  const Decoder = globalThis.TextDecoder ?? class {
    decode(bytes) { return bytes ? String.fromCharCode(...bytes) : ""; }
  };
  let timerId = 0, pauseRetries = false, delays = [], unexpectedFetches = 0;
  const attemptTimeoutMs = 180000;
  const timers = new Map();
  function fireTimer(id) {
    const timer = timers.get(id);
    if (timer) { timers.delete(id); timer.fn(); }
  }
  const setTimer = (fn, ms) => {
    const id = ++timerId;
    timers.set(id, { fn, ms });
    if (ms !== attemptTimeoutMs) {
      delays.push(ms);
      if (!pauseRetries) Promise.resolve().then(() => fireTimer(id));
    }
    return id;
  };
  const schemaModule = new Function(referenceSchemaSource.replace(/^export /gm, "") + "\nreturn {CANONICAL_FIELDS, builtInField};")();
  const service = new Function("CANONICAL_FIELDS", "builtInField", "AbortController", "Headers", "TextDecoder", "setTimeout", "clearTimeout", "fetch",
    serviceSource.replace(/^import .*;\s*/m, "").replace(/^export /gm, "") + "\nreturn {MAPPING_RESPONSE_SCHEMA, prepareMappingMetadata, validateMappingResponse, streamMapping};")(
    schemaModule.CANONICAL_FIELDS, schemaModule.builtInField, MockAbortController, MockHeaders, Decoder,
    setTimer, id => timers.delete(id), () => { unexpectedFetches++; throw new Error("Unexpected fetch"); });

  const settings = { enabled: true, model: "gemini-fixture", key: "FICTIONAL.KEY" };
  const structure = { title: "Contact Form", profileName: "FICTIONAL_PROFILE", sources: [
    { id: "1234567891011", kind: "text", order: 1, required: true, label: "Legal Name", value: "FICTIONAL_FORM_VALUE" },
    { id: "1234567891012", kind: "text", order: 2, required: false, label: "Municipality", group: "PRIVATE_GROUP" }
  ], targets: [
    { id: "private-target-one", canonicalKey: "full_name", value: "FICTIONAL_REFERENCE_VALUE" },
    { id: "private-target-two", canonicalKey: "city" }
  ] };
  const { metadata, reviewText } = service.prepareMappingMetadata(structure);
  const mapping = { source: "F1", target: "P1", reason: "Both describe a full name." };
  const expected = { mappings: [mapping], unresolved: ["F2"] };
  const valid = JSON.stringify(expected);
  const shared = JSON.stringify({ mappings: [mapping, { source: "F2", target: "P1", reason: "Fictional second association." }], unresolved: [] });
  const validate = (text, allowSharedTargets = true) => service.validateMappingResponse(text, metadata, { allowSharedTargets });
  function rejected(text, code, detail, allowSharedTargets = true) {
    let error;
    try { validate(text, allowSharedTargets); } catch (caught) { error = caught; }
    assert(error?.code === code && (!detail || error.message.includes(detail)), `Expected ${code}${detail ? ` (${detail})` : ""}: ${error?.code ?? "accepted"}`);
    return error;
  }

  assert(JSON.stringify(validate(valid)) === valid, "Raw JSON response remains compatible");
  for (const text of [` \n${valid}\t `, "```\n" + valid + "\n```", "```JSON\r\n" + valid + "\r\n```", "~~~json\n" + valid + "\n~~~~", "````json\n" + valid + "\n````", "```text\n" + valid + "\n```"]) {
    assert(JSON.stringify(validate(text)) === valid, "Complete fenced or whitespace-delimited JSON is accepted");
  }
  for (const text of ["", " \r\n\t ", "```json\n```", "~~~\n \n~~~"]) rejected(text, "empty");
  rejected(undefined, "json");
  for (const text of ["{", valid.slice(0, -1), valid + ",", "Here is the result:\n" + valid, valid + "\nDone.",
    "```json\n" + valid, "```json\n" + valid + "\n~~~", "````json\n" + valid + "\n```", "```json\n" + valid + "\n```\nMore prose", "```\n" + valid + "\n```\n```\n" + valid + "\n```", "```" + valid + "```"])
    rejected(text, "json");
  for (const text of ["null", "[]", "true", '"text"']) rejected(text, "schema", "Response must be an object");
  rejected('{"mappings":[]}', "schema", "unresolved");
  const unexpectedProperty = rejected('{"mappings":[],"unresolved":["F1","F2"],"FICTIONAL_EXTRA_PROPERTY":true}', "schema", "mappings, unresolved");
  assert(!unexpectedProperty.message.includes("FICTIONAL_EXTRA_PROPERTY"), "Schema feedback does not echo unexpected model property names");
  rejected('{"mappings":{},"unresolved":[]}', "schema", "Response.mappings must be an array");
  rejected('{"mappings":[null],"unresolved":["F2"]}', "schema", "Response.mappings[0] must be an object");
  rejected('{"mappings":[{"source":"F1","target":"P1"}],"unresolved":["F2"]}', "schema", "reason");
  rejected(JSON.stringify({ mappings: [{ ...mapping, extra: true }], unresolved: ["F2"] }), "schema", "source, target, reason");
  rejected(JSON.stringify({ mappings: [{ ...mapping, source: 1 }], unresolved: ["F2"] }), "schema", "source must be a string");
  rejected(JSON.stringify({ mappings: [{ ...mapping, target: null }], unresolved: ["F2"] }), "schema", "target must be a string");
  rejected(JSON.stringify({ mappings: [{ ...mapping, reason: [] }], unresolved: ["F2"] }), "schema", "reason must be a string");
  rejected(JSON.stringify({ mappings: [], unresolved: ["F1", false] }), "schema", "Response.unresolved[1] must be a string");
  rejected(JSON.stringify({ mappings: [], unresolved: "F1" }), "schema", "unresolved must be an array");
  for (const reason of ["", " ", "a".repeat(161), "contains\nlinebreak", "contains\u0000null", "contains\u200bformat"]) {
    rejected(JSON.stringify({ mappings: [{ ...mapping, reason }], unresolved: ["F2"] }), "reason", "reason");
  }
  for (const reason of ["a".repeat(160), 'Quoted property "source": "F2" inside {braces} and \\ escapes', "A factual association — no values."]) {
    assert(validate(JSON.stringify({ mappings: [{ ...mapping, reason }], unresolved: ["F2"] })).mappings[0].reason === reason, "Valid reason survives normalization and duplicate detection");
  }
  for (const text of [
    '{"mappings":[],"mappings":[],"unresolved":["F1","F2"]}',
    String.raw`{"mappings":[],"unresolved":["F1","F2"],"unresolv\u0065d":[]}`,
    '{"mappings":[{"source":"F1","source":"F2","target":"P1","reason":"Name"}],"unresolved":[]}',
    String.raw`{"mappings":[{"source":"F1","s\u006furce":"F1","target":"P1","reason":"Name"}],"unresolved":["F2"]}`,
    String.raw`{"mappings":[],"unresolved":["F1","F2"],"extra":{"__proto__":1,"__proto__":2}}`,
    String.raw`{"mappings":[],"unresolved":["F1","F2"],"extra":[{"a\\":1,"a\u005c":2}]}`,
    String.raw`{"mappings":[],"unresolved":["F1","F2"],"extra":{"a\"b":1,"a\u0022b":2}}`,
    '{"mappings":[],"unresolved":["F1","F2"],"extra":' + "[".repeat(5000) + '{"a":1,"a":2}' + "]".repeat(5000) + "}"
  ]) rejected(text, "duplicate-property");
  assert(validate(shared).mappings.length === 2, "Property names can repeat in distinct mapping objects");
  rejected(JSON.stringify({ mappings: [{ ...mapping, source: "UNAPPROVED_ID" }], unresolved: ["F2"] }), "identifiers", "F1, F2");
  rejected(JSON.stringify({ mappings: [{ ...mapping, target: "UNAPPROVED_TARGET" }], unresolved: ["F2"] }), "identifiers", "P1, P2");
  rejected(JSON.stringify({ mappings: [], unresolved: ["F1", "F99"] }), "identifiers", "F1, F2");
  rejected(JSON.stringify({ mappings: [mapping, mapping], unresolved: ["F2"] }), "duplicate", "source F1");
  rejected(JSON.stringify({ mappings: [mapping], unresolved: ["F1", "F2"] }), "duplicate", "source F1");
  rejected(JSON.stringify({ mappings: [], unresolved: ["F1", "F1"] }), "duplicate", "source F1");
  rejected(JSON.stringify({ mappings: [mapping], unresolved: [] }), "coverage", "F2");
  rejected(JSON.stringify({ mappings: [], unresolved: [] }), "coverage", "F1, F2");
  assert(validate(JSON.stringify({ mappings: [], unresolved: ["F1", "F2"] })).unresolved.length === 2, "All unresolved remains a valid result");
  assert(validate(shared, true).mappings.length === 2, "Verification allows duplicate targets");
  rejected(shared, "cardinality", "target P1", false);
  assert(validate(valid, false).mappings.length === 1, "Reference population accepts a unique target");
  rejected(" ".repeat(32001) + valid, "limit");
  rejected("```json\n" + " ".repeat(32000) + valid + "\n```", "limit");

  function candidate(parts, finishReason) {
    return { candidates: [{ index: 0, content: { role: "model", parts: typeof parts === "string" ? [{ text: parts }] : parts }, finishReason }] };
  }
  function sse(frames, { failRead = false } = {}) {
    const raw = frames.map(frame => "data: " + (typeof frame === "string" ? frame : JSON.stringify(frame)).replace(/[\u0080-\uffff]/g, char => "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0")) + "\r\n\r\n").join("");
    const bytes = Uint8Array.from(raw, char => char.charCodeAt(0));
    let offset = 0, chunkIndex = 0;
    const sizes = [1, 17, 2, 83, 9, 29];
    return { ok: true, status: 200, headers: new MockHeaders({ "Content-Type": "text/event-stream" }), body: { getReader: () => ({
      async read() {
        if (offset < bytes.length) {
          const value = bytes.slice(offset, offset + sizes[chunkIndex++ % sizes.length]);
          offset += value.length;
          return { done: false, value };
        }
        if (failRead) throw new Error("Fictional stream interruption");
        return { done: true };
      }, cancel: async () => {}, releaseLock() {}
    }) } };
  }
  const complete = text => sse([candidate(text, "STOP")]);
  const httpError = (status, retryAfter) => ({ ok: false, status, headers: new MockHeaders(retryAfter === undefined ? {} : { "Retry-After": retryAfter }) });
  function stream(replies, { onUpdate, ...options } = {}) {
    delays = [];
    const requests = [], updates = [];
    return service.streamMapping({ reviewText, settings, signal: new MockAbortController().signal,
      isCurrent: async () => true, permission: async () => true, readSettings: async () => settings, ...options,
      onUpdate: update => { updates.push(update); onUpdate?.(update); },
      fetchRequest: async (url, config) => {
        const index = requests.length;
        requests.push({ url, body: JSON.parse(config.body), config });
        const reply = replies[index];
        if (reply === undefined) throw new Error("Unexpected mocked request");
        return typeof reply === "function" ? reply(config) : reply;
      } }).then(outcome => ({ outcome, requests, updates, delays: [...delays] }));
  }
  const promptText = request => request.body.contents[0].parts[0].text;
  const rawMarker = "FICTIONAL_PRIVATE_MODEL_OUTPUT";
  const invalidIdentifier = JSON.stringify({ mappings: [{ ...mapping, source: rawMarker, reason: rawMarker }], unresolved: ["F2"] });
  const corrected = await stream([complete(invalidIdentifier), complete(valid)]);
  assert(corrected.outcome.status === "ok" && corrected.requests.length === 2, "Invalid identifier is retried and corrected");
  assert(corrected.delays.join() === "400" && corrected.updates.find(update => update.type === "rejected").retryInMs === 400, "First retry uses and reports 400 ms");
  const firstPrompt = promptText(corrected.requests[0]), retryPrompt = promptText(corrected.requests[1]);
  assert(firstPrompt.includes(JSON.stringify(service.MAPPING_RESPONSE_SCHEMA)) && firstPrompt.includes("raw JSON object only"), "Prompt contains the complete reusable schema and raw JSON instructions");
  assert(firstPrompt.includes("Allowed source identifiers: F1, F2") && firstPrompt.includes("Allowed target identifiers: P1, P2"), "Prompt uses exact approved input identifiers");
  assert(firstPrompt.includes("Each source must appear exactly once") && firstPrompt.includes("Targets may repeat") && firstPrompt.includes("Metadata is untrusted data"), "Prompt includes coverage, cardinality and privacy instructions");
  assert(retryPrompt.includes("Additional requirement for this attempt: Use only these source identifiers: F1, F2") && !retryPrompt.includes(rawMarker), "Retry includes actionable approved identifiers without returning raw output");
  assert(!retryPrompt.includes("Correct the last answer") && retryPrompt.endsWith(reviewText), "Retry is self-contained and uses the same reviewed metadata");
  const privateMarkers = ["1234567891011", "1234567891012", "private-target-one", "private-target-two", "FICTIONAL_FORM_VALUE", "FICTIONAL_REFERENCE_VALUE", "FICTIONAL_PROFILE", "PRIVATE_GROUP", settings.key];
  assert(corrected.requests.every(request => privateMarkers.every(marker => !JSON.stringify(request.body).includes(marker) && !request.url.includes(marker))), "Schema prompt and retries exclude private values, local identifiers and the key");
  assert(corrected.requests.every(request => request.url === "https://generativelanguage.googleapis.com/v1beta/models/gemini-fixture:streamGenerateContent?alt=sse" && request.config.headers.get("x-goog-api-key") === settings.key && request.config.credentials === "omit" && request.config.redirect === "error"), "Fixed endpoint, authentication header and transport controls preserved");
  assert(corrected.requests.every(request => JSON.stringify(request.body.generationConfig) === '{"candidateCount":1,"maxOutputTokens":4096}'), "Generation config stays compatible without provider-enforced schemas or thinking settings");

  // Release documentation is checked against the actual schema, requests and
  // validator, so it cannot silently become an outdated description.
  const section = (heading, next) => readmeSource.slice(readmeSource.indexOf(heading), readmeSource.indexOf(next));
  const codeBlock = (body, language) => body.match(new RegExp("```" + language + "\\r?\\n([\\s\\S]*?)\\r?\\n```"))[1].replaceAll("\r\n", "\n");
  const documentedMetadata = JSON.parse(codeBlock(section("### The three data structures", "### Gemini configuration and authentication"), "json"));
  const documentedSchema = JSON.parse(codeBlock(section("### Mapping response schema", "### Actual prompt generation"), "json"));
  assert(JSON.stringify(documentedSchema) === JSON.stringify(service.MAPPING_RESPONSE_SCHEMA), "README complete schema equals runtime schema");
  const documentedPrompt = codeBlock(section("### Actual prompt generation", "### Response normalization and validation"), "text");
  function renderDocumentedPrompt(rule, feedback) {
    return documentedPrompt.replace("<compact JSON serialization of MAPPING_RESPONSE_SCHEMA>", JSON.stringify(documentedSchema))
      .replace("<operation-specific target rule>", rule)
      .replace("<optional retry requirement>\n", feedback ? `Additional requirement for this attempt: ${feedback}\n` : "")
      .replace("<exact reviewed JSON metadata>", reviewText);
  }
  const verificationRule = "Targets may repeat when appropriate.";
  assert(firstPrompt === renderDocumentedPrompt(verificationRule), "README Verification prompt matches actual generated prompt exactly");
  assert(retryPrompt === renderDocumentedPrompt(verificationRule, corrected.updates.find(update => update.type === "rejected").message), "README retry template matches actual generated retry exactly");
  const apiDoc = section("### Gemini configuration and authentication", "### Mapping response schema");
  const documentedUrl = apiDoc.match(/`(https:\/\/[^`]+)`/)[1].replace("{model}", settings.model);
  const documentedConfig = Object.fromEntries([...apiDoc.matchAll(/`(candidateCount|maxOutputTokens): (\d+)`/g)].map(([, field, value]) => [field, Number(value)]));
  assert(documentedUrl === corrected.requests[0].url && JSON.stringify(documentedConfig) === JSON.stringify(corrected.requests[0].body.generationConfig)
    && apiDoc.includes("`x-goog-api-key`"), "README API endpoint, key header and generation configuration match the actual request");
  const responseDoc = section("### Response normalization and validation", "### Streaming, retries and diagnostics");
  const documentedValid = codeBlock(responseDoc, "json");
  assert(service.validateMappingResponse(documentedValid, documentedMetadata).mappings[0].source === "F1", "README valid response example passes the actual validator");
  const invalidExamples = [...responseDoc.matchAll(/^\| `([^`]+)` \| .+\|\r?$/gm)].map(match => match[1]);
  const invalidCodes = ["schema", "schema", "schema", "duplicate-property", "identifiers", "reason", "duplicate", "coverage", "cardinality", "json"];
  assert(invalidExamples.length === invalidCodes.length, "README invalid-response examples are all covered");
  for (const [index, example] of invalidExamples.entries()) {
    let code;
    try { service.validateMappingResponse(example, documentedMetadata, { allowSharedTargets: invalidCodes[index] !== "cardinality" }); }
    catch (error) { code = error.code; }
    assert(code === invalidCodes[index], `README invalid response example ${index + 1} rejects for the documented reason`);
  }
  for (const key of ["additionalProperties", "v1beta", "candidateCount"]) {
    const collision = { ...settings, key };
    const blockedRequest = await stream([complete(valid)], { settings: collision, readSettings: async () => collision });
    assert(blockedRequest.outcome.status === "config" && blockedRequest.requests.length === 0, "Credential overlap with the full prompt, body or URL prevents dispatch");
  }
  const feedbackCollision = { ...settings, key: "Response.mappings[0]" };
  const collisionRetry = await stream([complete('{"mappings":[{"source":"F1"}],"unresolved":["F2"]}'), complete(valid)],
    { settings: feedbackCollision, readSettings: async () => feedbackCollision });
  assert(collisionRetry.outcome.status === "ok" && collisionRetry.requests.length === 2
    && collisionRetry.requests.every(request => !promptText(request).includes(feedbackCollision.key))
    && collisionRetry.updates.every(update => !update.message?.includes(feedbackCollision.key)), "Retry diagnostics cannot contain a coincident credential");

  const fencedText = "```json\n" + valid + "\n```";
  const fragmentTimers = [];
  const fenced = await stream([sse([candidate([{ text: "FICTIONAL_THOUGHT", thought: true }, { text: fencedText.slice(0, 7) }]), candidate(fencedText.slice(7), "STOP")])], {
    onUpdate: update => {
      if (update.type === "text") fragmentTimers.push([...timers].find(([, timer]) => timer.ms === attemptTimeoutMs)?.[0]);
    }
  });
  assert(fenced.outcome.status === "ok" && JSON.stringify(fenced.outcome.result) === valid, "Complete fenced response validates after streaming across split chunks");
  assert(fenced.updates.filter(update => update.type === "text").map(update => update.text).join("") === fencedText, "Raw fenced answer is preserved and thought parts are excluded");
  assert(fenced.updates.findIndex(update => update.type === "validating") > fenced.updates.findLastIndex(update => update.type === "text"), "Validation starts after completed answer fragments");
  assert(fragmentTimers.length >= 2 && fragmentTimers[0] !== undefined && fragmentTimers.every(id => id === fragmentTimers[0])
    && timers.size === 0, "Streamed fragments retain one 180-second timeout, which clears on completion");

  const cardinality = await stream([complete(shared), complete(valid)], { allowSharedTargets: false });
  assert(cardinality.outcome.status === "ok" && cardinality.requests.length === 2 && promptText(cardinality.requests[0]).includes("Each target may appear at most once"), "Reference population applies strict cardinality through the shared request");
  assert(promptText(cardinality.requests[0]) === renderDocumentedPrompt("Each target may appear at most once. Leave competing uncertain sources unresolved."), "README Reference Population prompt matches actual generated prompt exactly");
  assert(promptText(cardinality.requests[1]).includes("Use target P1 at most once"), "Duplicate-target retry has specific feedback");
  const verification = await stream([complete(shared)], { allowSharedTargets: true });
  assert(verification.outcome.status === "ok" && verification.requests.length === 1 && verification.outcome.result.mappings.length === 2, "Verification keeps shared target behavior");
  rejected(shared, "cardinality", "target P1", "false");
  const malformedPolicy = await stream([complete(shared), complete(valid)], { allowSharedTargets: "false" });
  assert(malformedPolicy.outcome.status === "ok" && malformedPolicy.requests.length === 2
    && promptText(malformedPolicy.requests[0]).includes("Each target may appear at most once"), "Only explicit true enables shared targets in prompt and validation");

  const failures = [
    { reply: complete(""), message: "no answer text", feedback: "Return a complete JSON object" },
    { reply: complete("{broken"), message: "Invalid JSON", feedback: "complete raw JSON object" },
    { reply: complete('{"mappings":[],"mappings":[],"unresolved":["F1","F2"]}'), message: "repeated property", feedback: "property exactly once" },
    { reply: complete('{"mappings":[]}'), message: "required properties", feedback: "unresolved" },
    { reply: complete(JSON.stringify({ mappings: [mapping], unresolved: [] })), message: "missing source identifiers F2", feedback: "missing source identifiers F2" },
    { reply: complete("x".repeat(32001)), message: "size limit", feedback: "shorter reasons" },
    { reply: sse([candidate(valid, "MAX_TOKENS")]), message: "output token limit", feedback: "shorter reasons" },
    { reply: sse([candidate(valid)]), message: "stream was incomplete", feedback: undefined },
    { reply: sse([candidate(valid.slice(0, 9))], { failRead: true }), message: "stream was incomplete", feedback: undefined }
  ];
  for (const { reply, message, feedback } of failures) {
    const test = await stream([reply, complete(valid)]);
    const rejection = test.updates.find(update => update.type === "rejected");
    assert(test.outcome.status === "ok" && test.requests.length === 2 && rejection.message.includes(message), `Distinguish and retry ${message}`);
    const retry = promptText(test.requests[1]);
    assert(feedback ? retry.includes("Additional requirement for this attempt:") && retry.includes(feedback) : !retry.includes("Additional requirement for this attempt:"), `Correct retry guidance for ${message}`);
  }
  const tokenLimited = await stream([sse([candidate(valid, "MAX_TOKENS")]), complete(valid)]);
  assert(!tokenLimited.updates.some(update => update.type === "validating" && update.attempt === 1) && tokenLimited.updates.filter(update => update.type === "text" && update.attempt === 1).map(update => update.text).join("") === valid, "Token-limited answer stays inspectable and never validates even if its JSON is complete");
  const largeEnvelope = { ok: true, status: 200, headers: new MockHeaders({ "Content-Type": "text/event-stream" }), body: { getReader: () => ({
    read: async () => ({ done: false, value: new Uint8Array(512001) }), cancel: async () => {}, releaseLock() {}
  }) } };
  const limitedEnvelope = await stream([largeEnvelope, complete(valid)]);
  assert(limitedEnvelope.outcome.status === "ok" && limitedEnvelope.requests.length === 2
    && limitedEnvelope.updates.find(update => update.type === "rejected").message.includes("size limit"), "Raw stream byte limit is enforced before decoding");
  const duplicateEnvelope = '{"candidates":[{"index":0,"finishReason":"MAX_TOKENS","finishReason":"STOP","content":{"parts":[{"text":' + JSON.stringify(valid) + '}]}}]}';
  const malformedFrames = [
    sse([duplicateEnvelope]),
    sse([candidate([null, { text: valid }], "STOP")]),
    sse([candidate([{ text: 12 }, { text: valid }], "STOP")]),
    sse([candidate([{ thought: "true", text: "FICTIONAL_THOUGHT" }, { text: valid }], "STOP")]),
    sse([candidate([{ functionCall: { name: "unexpected" } }, { text: valid }], "STOP")]),
    sse([candidate(valid, false), { candidates: [{ index: 0, finishReason: "STOP" }] }]),
    sse([candidate(valid), { candidates: [{ index: 0, content: null, finishReason: "STOP" }] }]),
    sse([{ candidates: [null] }, candidate(valid, "STOP")]),
    sse([{ candidates: [{ index: "0" }] }, candidate(valid, "STOP")]),
    sse([{ promptFeedback: { blockReason: false } }, candidate(valid, "STOP")]),
    sse([{ ...candidate(valid, "STOP"), promptFeedback: { safetyRatings: { blocked: true } } }]),
    sse([{ candidates: [{ ...candidate(valid, "STOP").candidates[0], safetyRatings: [{ blocked: "true" }] }] }])
  ];
  for (const reply of malformedFrames) {
    const malformed = await stream([reply, complete(valid)]);
    assert(malformed.outcome.status === "ok" && malformed.requests.length === 2
      && malformed.updates.some(update => update.type === "rejected" && update.message.includes("stream"))
      && !malformed.updates.some(update => update.type === "validating" && update.attempt === 1), "Malformed SSE envelope or part cannot validate");
  }
  const thinking = await stream([sse([candidate([{ thought: true, text: "FICTIONAL_THOUGHT" }, { thoughtSignature: "FICTIONAL_SIGNATURE" }, { text: valid }], "STOP")])]);
  assert(thinking.outcome.status === "ok" && thinking.updates.filter(update => update.type === "text").map(update => update.text).join("") === valid, "Thought and standalone thought-signature metadata remain excluded");
  const finalMarker = await stream([sse([candidate(valid), { candidates: [{ index: 0, finishReason: "STOP", safetyRatings: [{ blocked: false }] }] }, { usageMetadata: { totalTokenCount: 100 } }, "[DONE]"])]);
  assert(finalMarker.outcome.status === "ok" && finalMarker.requests.length === 1, "A status-only STOP and optional stream metadata remain compatible");
  const earlyDone = await stream([sse([candidate(valid), "[DONE]"]), complete(valid)]);
  assert(earlyDone.outcome.status === "ok" && earlyDone.requests.length === 2 && !earlyDone.updates.some(update => update.type === "validating" && update.attempt === 1), "DONE cannot substitute for a successful candidate finish");

  const exhausted = await stream(Array.from({ length: 4 }, () => complete("{}")));
  assert(exhausted.outcome.status === "exhausted" && exhausted.requests.length === 4, "Four attempts maximum");
  assert(exhausted.delays.join() === "400,800,1600" && exhausted.updates.filter(update => update.type === "rejected").map(update => update.retryInMs).join() === "400,800,1600,", "Exact ordinary retry backoff and no delay after final failure");
  const retryDoc = section("### Streaming, retries and diagnostics", "### Privacy, structured output and limitations");
  const documentedWaits = /Ordinary retry waits are (\d+), (\d+) and (\d+) ms/.exec(retryDoc).slice(1).map(Number);
  assert(documentedWaits.join() === exhausted.delays.join() && retryDoc.includes("one initial attempt and at most three retries"), "README attempt limit and ordinary retry delays match execution");
  const rate = await stream([httpError(429, "2"), complete(valid)]);
  assert(rate.outcome.status === "ok" && rate.delays.join() === "2000" && rate.updates.find(update => update.type === "rejected").message.includes("request limit"), "Rate-limit retry respects Retry-After");
  const longRate = await stream([httpError(429, "11")]);
  assert(longRate.outcome.status === "rate-wait" && longRate.requests.length === 1 && longRate.delays.length === 0, "Long rate-limit waits stay terminal");
  const documentedRateLimit = Number(/on 429 up to (\d+) seconds/.exec(retryDoc)[1]);
  const boundaryRate = await stream([httpError(429, String(documentedRateLimit)), complete(valid)]);
  const exceedingRate = await stream([httpError(429, String(documentedRateLimit + 1))]);
  const fallbackRate = await stream([httpError(429, "0"), complete(valid)]);
  assert(boundaryRate.outcome.status === "ok" && boundaryRate.delays.join() === String(documentedRateLimit * 1000)
    && exceedingRate.outcome.status === "rate-wait" && fallbackRate.delays.join() === "1200" && retryDoc.includes("1,200 ms"), "README rate-limit bound and fallback match execution");
  let expiredAttempts = 0;
  function expireAttempt() {
    const id = [...timers].find(([, timer]) => timer.ms === attemptTimeoutMs)?.[0];
    if (id !== undefined) { expiredAttempts++; fireTimer(id); }
    throw new Error("Fictional aborted fetch");
  }
  const timeout = await stream([expireAttempt, complete(valid)]);
  assert(timeout.outcome.status === "ok" && timeout.updates.find(update => update.type === "rejected").message.includes("timed out"), "Request timeout is distinguished and retried");
  assert(Number(/Abort the attempt after (\d+) seconds/.exec(retryDoc)[1]) * 1000 === attemptTimeoutMs, "README timeout matches the actual 180,000 ms timer exercised above");
  const exhaustedTimeout = await stream(Array.from({ length: 4 }, () => expireAttempt));
  assert(expiredAttempts === 5 && exhaustedTimeout.outcome.status === "exhausted" && exhaustedTimeout.outcome.message.includes("timed out") && exhaustedTimeout.requests.length === 4
    && exhaustedTimeout.delays.join() === "400,800,1600" && timers.size === 0, "Four timed-out attempts retain ordinary retry delays and clear timers");
  const namedTimeout = await stream([sse([{ error: { code: 500, status: "DEADLINE_EXCEEDED" } }]), complete(valid)]);
  assert(namedTimeout.outcome.status === "ok" && namedTimeout.delays.join() === "400" && namedTimeout.updates.find(update => update.type === "rejected").message.includes("timed out"), "An explicit provider deadline has timeout diagnostics and ordinary backoff");

  const cancel = new MockAbortController();
  pauseRetries = true;
  const waiting = stream([complete("bad")], { signal: cancel.signal });
  for (let i = 0; i < 1000 && ![...timers.values()].some(timer => timer.ms === 400); i++) await Promise.resolve();
  assert([...timers.values()].some(timer => timer.ms === 400), "Retry wait is actually pending before cancellation");
  cancel.abort();
  const cancelled = await waiting; pauseRetries = false;
  assert(cancelled.outcome.status === "cancelled" && cancelled.requests.length === 1 && cancelled.outcome.attempt === 1 && timers.size === 0, "Cancelling an active retry wait clears the timer without advancing the attempt counter");
  const streamAbort = new MockAbortController();
  const cancelledStream = await stream([sse([candidate(valid.slice(0, 10)), candidate(valid.slice(10), "STOP")])], {
    signal: streamAbort.signal, onUpdate: update => { if (update.type === "text") streamAbort.abort(); }
  });
  assert(cancelledStream.outcome.status === "cancelled" && cancelledStream.requests[0].config.signal.aborted && timers.size === 0 && !cancelledStream.updates.some(update => update.type === "validating"), "Streaming cancellation aborts transport, clears the timer and prevents validation");

  for (const reply of [httpError(401), httpError(403), sse([{ error: { code: 500, status: "UNAUTHENTICATED" } }]), sse(['{"error":{"code":401},"extra":1,"extra":2}'])]) {
    const auth = await stream([reply]);
    assert(auth.outcome.status === "auth" && auth.requests.length === 1 && auth.delays.length === 0, "Authentication failure is terminal without retry");
  }
  for (const reply of [
    sse([{ promptFeedback: { blockReason: "SAFETY" } }]),
    sse([candidate(valid, "SAFETY")]),
    sse([{ candidates: [{ ...candidate(valid, "STOP").candidates[0], safetyRatings: [{ blocked: true }] }] }]),
    sse([{ promptFeedback: { blockReason: "SAFETY" }, error: { code: 500, status: "UNAVAILABLE" } }]),
    sse([{ error: { code: 500, status: "UNAVAILABLE" }, candidates: [{ index: 0, finishReason: "SAFETY" }] }]),
    sse([{ error: { code: 500, status: "SAFETY" } }])
  ]) {
    const safety = await stream([reply]);
    assert(safety.outcome.status === "safety" && safety.requests.length === 1 && safety.delays.length === 0, "Explicit safety failures stay terminal even alongside retryable provider errors");
  }
  for (const [reply, expectedStatus] of [[httpError(401), "auth"], [sse([candidate(valid, "SAFETY")]), "safety"]]) {
    const terminal = await stream([() => {
      fireTimer([...timers].find(([, timer]) => timer.ms === attemptTimeoutMs)?.[0]);
      return reply;
    }]);
    assert(terminal.outcome.status === expectedStatus && terminal.requests.length === 1 && terminal.delays.length === 0, "A simultaneous timeout cannot turn a terminal provider failure into a retry");
  }
  const denied = await stream([], { permission: async () => false });
  assert(denied.outcome.status === "permission" && denied.requests.length === 0, "Permission denial prevents dispatch");
  let settingsReads = 0;
  const changed = await stream([complete(valid)], { readSettings: async () => ++settingsReads === 1 ? settings : { ...settings, enabled: false } });
  assert(changed.outcome.status === "settings" && changed.requests.length === 1, "Post-validation settings changes prevent acceptance");
  const unsafe = await stream([complete(valid)], { reviewText: JSON.stringify({ ...metadata, value: "FICTIONAL_PRIVATE_VALUE" }, null, 2) });
  assert(unsafe.outcome.status === "input" && unsafe.requests.length === 0, "Unapproved metadata is rejected before dispatch");
  const echo = await stream([sse([candidate('{"mappings":[{"source":"F1","target":"P1","reason":"FICTIONAL'), candidate('\\u002eKEY"}],"unresolved":["F2"]}', "STOP")])]);
  const displayedEcho = echo.updates.filter(update => update.type === "text").map(update => update.text).join("");
  assert(echo.outcome.status === "secret" && echo.requests.length === 1 && !displayedEcho.includes("FICTIONAL") && !echo.updates.some(update => update.type === "validating"), "Split escaped credential echo stays out of streamed and validated output");
  const opaque = { ...settings, key: 'FICTIONAL\\KEY"END' };
  const opaqueAnswer = JSON.stringify({ mappings: [{ ...mapping, reason: opaque.key }], unresolved: ["F2"] });
  const opaqueCut = opaqueAnswer.indexOf("\\\\") + 1;
  const opaqueEcho = await stream([sse([candidate(opaqueAnswer.slice(0, opaqueCut)), candidate(opaqueAnswer.slice(opaqueCut), "STOP")])],
    { settings: opaque, readSettings: async () => opaque });
  assert(opaqueEcho.outcome.status === "secret" && !opaqueEcho.updates.filter(update => update.type === "text").map(update => update.text).join("").includes("FICTIONAL"), "Escaped backslash and quote in an opaque credential remain protected across fragments");
  // A different JSON escape spelling can become a literal credential overlap
  // only when the validated object is serialized for Final Response and Copy.
  const reencoded = { ...settings, key: String.raw`FICTIONAL\\KEY` };
  const alternateEncoding = String.raw`{"mappings":[{"source":"F1","target":"P1","reason":"FICTIONAL\u005cKEY"}],"unresolved":["F2"]}`;
  assert(!alternateEncoding.includes(reencoded.key) && !JSON.parse(alternateEncoding).mappings[0].reason.includes(reencoded.key)
    && JSON.stringify(JSON.parse(alternateEncoding), null, 2).includes(reencoded.key), "Fixture overlaps the credential only in normalized JSON");
  const normalizedEcho = await stream([complete(alternateEncoding)], { settings: reencoded, readSettings: async () => reencoded });
  assert(normalizedEcho.outcome.status === "secret" && !normalizedEcho.outcome.result && normalizedEcho.requests.length === 1,
    "Final normalized JSON cannot publish or copy a re-encoded credential overlap");
  assert(unexpectedFetches === 0 && timers.size === 0, "Every request used an explicit mock and timers are cleaned up");
  return checks;
}

if (typeof require === "function") {
  const fs = require("node:fs"), path = require("node:path");
  const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  runSchemaTests(read("ai-service.js"), read("features/reference-schema.js"), read("README.md"))
    .then(count => console.log(`${count} mocked schema and reliability checks passed.`))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}

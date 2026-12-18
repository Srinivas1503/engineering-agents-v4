// Run with Node: node tests/ai-feedback.test.cjs
// Uses fictional data, fake DOM controls, timers and browser APIs; no network.
async function runTests(panelSource, serviceSource, schemaSource, html, css, theme, manifestText) {
  let checks = 0;
  function assert(condition, message) {
    if (!condition) throw new Error(message);
    checks++;
  }
  function deferred() {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
  }
  const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
  class Control {
    constructor(text = "") {
      this.textContent = text;
      this.dataset = {};
      this.attributes = {};
      this.children = [];
      this.listeners = {};
      this.value = "";
    }
    addEventListener(name, handler) { this.listeners[name] = handler; }
    fire(name) { return this.listeners[name]?.({ isTrusted: true, preventDefault() {} }); }
    setAttribute(name, value) { this.attributes[name] = value; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    appendData(value) { this.textContent += value; }
    get length() { return this.textContent.length; }
    set disabled(value) {
      this.isDisabled = value;
      if (value && fakeDocument.activeElement === this) fakeDocument.activeElement = fakeDocument.body;
    }
    get disabled() { return this.isDisabled; }
    focus() { fakeDocument.activeElement = this; }
  }
  class Abort {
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
  const event = () => ({ addListener(fn) { this.fire = fn; } });
  const buttons = Object.fromEntries([...html.matchAll(/<button id="ai-([\w-]+)"[^>]*>([^<]+)<\/button>/g)]
    .map(([, id, label]) => [id, new Control(label)]));
  const get = id => buttons[id] ??= new Control();
  const timers = new Map();
  let timerId = 0;
  const setTimer = (fn, ms) => { timers.set(++timerId, { fn, ms }); return timerId; };
  const clearTimer = id => timers.delete(id);
  function expireTimers() {
    for (const [id, { fn, ms }] of [...timers]) {
      assert(ms === 2000, "Feedback duration must be two seconds");
      if (timers.delete(id)) fn();
    }
  }
  const fakeWindow = new Control();
  const fakeDocument = Object.assign(new Control(), { body: new Control(), hasFocus: () => true,
    createElement: () => new Control(), createTextNode: text => new Control(text) });
  fakeDocument.activeElement = fakeDocument.body;
  get("settings").contains = element => ["save", "remove-key", "permission", "enabled", "model", "key"].some(id => get(id) === element);
  const settingsChange = event(), permissionAdded = event(), permissionRemoved = event();
  const api = { storage: { onChanged: settingsChange }, permissions: {
    onAdded: permissionAdded, onRemoved: permissionRemoved, request: () => { permissionRequests++; return permission.promise; }
  } };
  const settingsKey = "aiSessionSettings", origin = "https://generativelanguage.googleapis.com/*";
  let settings = { enabled: true, model: "gemini-fixture", key: "FAKE.KEY" }, access = false;
  let readGate;
  let save = deferred(), removal = deferred(), permission = deferred(), clipboard = deferred();
  let saves = 0, removals = 0, copies = 0, requests = 0, applied = 0, permissionRequests = 0, stream;
  const schema = new Function(schemaSource.replace(/^export /gm, "") + "\nreturn {CANONICAL_FIELDS, builtInField};")();
  let storedSession = {}, accessLevel, unexpectedFetches = 0;
  const serviceChrome = { storage: { session: { get: async key => ({ [key]: storedSession[key] }),
    set: async data => { storedSession = { ...storedSession, ...data }; },
    setAccessLevel: async value => { accessLevel = value.accessLevel; } } } };
  const service = new Function("CANONICAL_FIELDS", "builtInField", "AbortController", "Headers", "TextDecoder", "chrome", "fetch", "setTimeout", "clearTimeout",
    serviceSource.replace(/^import .*;\s*/m, "").replace(/^export /gm, "") + "\nreturn {normalizeKey, readAISettings, saveAISettings, removeAIKey, prepareMappingMetadata, streamMapping};")(
    schema.CANONICAL_FIELDS, schema.builtInField, Abort, class { constructor(values) { this.values = values; } },
    class { decode(bytes) { return bytes ? String.fromCharCode(...bytes) : ""; } }, serviceChrome,
    () => { unexpectedFetches++; throw new Error("Unexpected fetch"); },
    (fn, ms) => ms === 0 ? (Promise.resolve().then(fn), 0) : 1, () => {});
  const structure = { status: "ok", scope: "fixture", sources: [{ id: "1", kind: "text", order: 1, required: false, label: "Legal Name" }],
    targets: [{ id: "p", canonicalKey: "full_name" }] };
  const result = { mappings: [{ source: "F1", target: "P1", reason: "Both describe a name." }], unresolved: [] };
  const env = {
    aiResponse: { querySelector: selector => get(selector.slice(4)) }, document: fakeDocument, window: fakeWindow,
    chrome: api, navigator: { locks: { request: (_name, _options, fn) => fn({}) }, clipboard: { writeText: () => { copies++; return clipboard.promise; } } },
    crypto: { randomUUID: () => "test" }, AbortController: Abort, setTimeout: setTimer, clearTimeout: clearTimer,
    AI_SETTINGS_KEY: settingsKey, GEMINI_PERMISSION: origin, MAX_AI_ATTEMPTS: 4,
    REFERENCE_TEMPLATES_KEY: "templates", SAVED_MAPPINGS_KEY: "mappings", PANEL_SECTION_KEY: "section",
    sectionChanged: false, showSection() {}, send() {},
    readAISettings: async () => readGate ? readGate.promise : { ...settings }, hasGeminiPermission: async () => access,
    normalizeKey: service.normalizeKey, prepareMappingMetadata: service.prepareMappingMetadata,
    saveAISettings: async value => { saves++; const outcome = await save.promise; if (outcome === "ok") settings = { ...settings, ...value, key: value.key ?? settings.key }; return outcome; },
    removeAIKey: async () => { removals++; await removal.promise; settings.key = ""; },
    streamMapping: options => { requests++; stream = { ...deferred(), ...options }; return stream.promise; }
  };
  const source = panelSource.slice(panelSource.indexOf("function setupAIResponse()"), panelSource.indexOf("async function refreshPage("));
  const panel = new Function(...Object.keys(env), source + "\nreturn setupAIResponse();")(...Object.values(env));
  const click = id => get(id).fire("click");
  const submit = () => get("settings").fire("submit");
  const label = id => get(id).textContent;
  const state = id => get(id).dataset.feedback;
  const target = owner => ({ owner, binding: { tabId: 1, documentId: "fixture", formId: "form", profileId: "p" },
    load: async () => structure, clear() {}, apply() { applied++; return true; } });
  await flush();
  assert(!get("save").disabled && !get("remove-key").disabled, "Settings controls initialized");
  get("save").focus();
  const saving = submit();
  assert(label("save") === "Saving..." && state("save") === "loading", "Save indicates pending operation");
  assert(get("save").disabled && get("remove-key").disabled && get("permission").disabled && get("key").disabled, "Conflicting controls disabled");
  await submit(); await click("remove-key"); await click("permission");
  assert(saves === 1 && removals === 0, "Repeated or conflicting settings actions blocked");
  settingsChange.fire({ [settingsKey]: {} }, "session");
  assert(label("save") === "Saving...", "Storage event does not overwrite loading feedback");
  save.resolve("ok"); await saving; await flush();
  assert(label("save") === "Settings saved" && state("save") === "success", "Local save success");
  assert(label("availability").includes("Gemini checks the API key during a reviewed request"), "Save does not imply authentication");
  assert(fakeDocument.activeElement === get("save"), "Keyboard focus returns to Save after its temporary disabled state");
  settingsChange.fire({ [settingsKey]: {} }, "session"); await flush();
  assert(label("availability").includes("Settings saved for this browser session"), "Late storage event preserves local save confirmation");
  expireTimers(); assert(label("save") === "Save settings" && !state("save"), "Successful save restores its original label");
  settings.model = "gemini-external"; settingsChange.fire({ [settingsKey]: {} }, "session"); await flush();
  assert(get("model").value === settings.model && !label("availability").includes("Settings saved for this browser session"), "Actual external settings change supersedes an earlier save confirmation");
  save = deferred(); const repeatSave = submit(); save.resolve("ok"); await repeatSave; await flush();
  save = deferred(); const savingAgain = submit();
  expireTimers();
  assert(label("save") === "Saving...", "Old timer cannot reset a new submission");
  save.resolve("model"); await savingAgain; await flush();
  assert(state("save") === "error" && label("availability").includes("model ID"), "Invalid settings feedback");
  expireTimers(); assert(label("save") === "Save settings" && !state("save"), "Original save label restored");
  get("model").value = "invalid-model";
  save = deferred(); let pending = submit(); save.reject(new Error("fixture")); await pending; await flush();
  assert(state("save") === "error" && label("availability").includes("Could not save"), "Storage rejection reports save failure");
  access = true; permissionAdded.fire({ origins: [origin] }); await flush();
  assert(get("model").value === "invalid-model" && label("availability").includes("Could not save"), "Permission refresh preserves failed save draft and error");
  access = false; permissionRemoved.fire({ origins: [origin] }); await flush();
  get("model").value = settings.model;
  pending = click("permission");
  assert(state("permission") === "loading", "Permission prompt loading feedback");
  permission.resolve(false); await pending; await flush();
  assert(state("permission") === "error" && !get("permission").disabled, "Permission denial permits retry");
  permission = deferred(); pending = click("permission"); access = true;
  permissionAdded.fire({ origins: [origin] }); permission.resolve(true); await pending; await flush();
  assert(label("permission") === "Access granted" && get("permission").disabled, "Permission success feedback");
  pending = click("remove-key");
  assert(state("remove-key") === "loading", "Remove loading feedback");
  removal.reject(new Error("fixture")); await pending; await flush();
  assert(state("remove-key") === "error" && !get("remove-key").disabled, "Remove error allows retry");
  removal = deferred(); pending = click("remove-key"); removal.resolve(); await pending; await flush();
  assert(label("remove-key") === "Key removed" && get("remove-key").disabled, "Remove success disables unavailable action");
  readGate = deferred(); settingsChange.fire({ [settingsKey]: {} }, "session");
  readGate.reject(new Error("fixture read failure")); await flush(); readGate = undefined;
  assert(!get("remove-key").disabled && get("send").disabled, "Failed settings read keeps credential removal available and sending disabled");
  settings.key = "FAKE.KEY"; settingsChange.fire({ [settingsKey]: {} }, "session"); await flush();
  await panel.prepare(target("reference-import"));
  assert(!get("send").disabled && !get("send").hidden && !get("preview").hidden, "Reviewed preview is required before send");
  pending = click("send"); await click("send"); await flush();
  assert(requests === 1 && state("send") === "loading", "Repeated sends blocked");
  assert(stream.allowSharedTargets === false, "Reference population requests disallow duplicate AI targets");
  stream.onUpdate({ type: "attempt", attempt: 1 });
  assert(label("status").includes("waiting for Gemini") && get("preview").hidden && !get("send").hidden, "Waiting status with visible send feedback");
  stream.onUpdate({ type: "text", attempt: 1, text: "bad" });
  assert(label("status").includes("streaming response"), "Streaming status");
  stream.onUpdate({ type: "validating", attempt: 1 });
  assert(label("status").includes("validating response"), "Validation status");
  stream.onUpdate({ type: "rejected", attempt: 1, message: "Invalid JSON.", retryInMs: 400 });
  assert(label("status").includes("Waiting to retry (attempt 2 of 4)"), "Retry waiting status");
  assert(label("status").includes("Invalid JSON.") && label("status").includes("0.4 seconds"), "Retry status displays validation detail and waiting time");
  assert(get("attempts").children[0].open === false && get("copy").disabled, "Failed output separate and not copyable");
  stream.onUpdate({ type: "attempt", attempt: 2 });
  stream.onUpdate({ type: "validating", attempt: 2 });
  stream.onUpdate({ type: "text", attempt: 2, text: JSON.stringify(result) });
  assert(label("status").includes("validating response"), "Late buffered text cannot revert validation status");
  stream.resolve({ status: "ok", result, attempt: 2 }); await pending;
  assert(applied === 1 && label("status").includes("References") && state("send") === "success", "Reference-specific success");
  assert(!get("copy").disabled && get("final").open && get("send").disabled, "Only completed response copyable");
  get("copy").focus(); pending = click("copy"); await click("copy");
  assert(copies === 1 && state("copy") === "loading", "Clipboard pending guard");
  clipboard.reject(new Error("fixture")); await pending;
  assert(state("copy") === "error" && !get("copy").disabled, "Clipboard failure feedback");
  assert(fakeDocument.activeElement === get("copy"), "Keyboard focus returns to Copy after failure");
  clipboard = deferred(); pending = click("copy"); clipboard.resolve(); await pending;
  assert(state("copy") === "success" && label("status") === "Validated response copied.", "Copy success feedback");
  clipboard = deferred(); pending = click("copy"); await click("clear");
  clipboard.resolve(); await pending;
  assert(label("status") === "AI response cleared." && state("clear") === "success" && get("copy").disabled, "Late copy cannot overwrite clear");
  await panel.prepare(target("verification"));
  expireTimers(); assert(!get("send").hidden, "Old feedback timers cannot hide a new preview");
  pending = click("send"); await flush(); const oldStream = stream;
  stream.onUpdate({ type: "attempt", attempt: 1 });
  stream.onUpdate({ type: "rejected", attempt: 1, message: "Fixture failure." });
  await click("cancel");
  assert(oldStream.signal.aborted && state("cancel") === "success", "Cancel aborts during retry wait");
  await panel.prepare(target("verification"));
  oldStream.onUpdate({ type: "attempt", attempt: 2 }); oldStream.resolve({ status: "ok", result, attempt: 2 }); await pending;
  assert(applied === 1 && label("status") === "Review the metadata before sending.", "Stale stream and outcome ignored");
  pending = click("send"); await flush(); stream.onUpdate({ type: "attempt", attempt: 1 });
  assert(stream.allowSharedTargets === true, "Verification requests allow shared AI targets");
  stream.resolve({ status: "ok", result, attempt: 1 }); await pending;
  assert(applied === 2 && label("status").includes("Verification"), "Verification-specific success");
  await panel.prepare(target("verification")); pending = click("send"); await flush();
  stream.onUpdate({ type: "attempt", attempt: 1 }); stream.resolve({ status: "auth", attempt: 1, message: "Gemini rejected the API key." }); await pending;
  assert(state("send") === "error" && get("copy").disabled && label("status").includes("Attempt 1 of 4 failed") && label("status").includes("rejected"), "Terminal error feedback");
  await panel.prepare(target("verification")); pending = click("send"); await flush();
  stream.onUpdate({ type: "attempt", attempt: 4 });
  stream.onUpdate({ type: "rejected", attempt: 4, message: "Fixture failure." });
  assert(!label("status").includes("Waiting to retry"), "Last attempt does not promise another retry");
  stream.resolve({ status: "exhausted", message: "All four attempts failed." }); await pending;
  assert(state("send") === "error" && get("copy").disabled, "Exhausted attempts remain unvalidated");
  await panel.prepare(target("verification")); pending = click("send"); await flush();
  stream.onUpdate({ type: "attempt", attempt: 1 });
  access = false; permissionRemoved.fire({ origins: [origin] }); await flush();
  assert(stream.signal.aborted && label("status") === "Gemini access was revoked.", "Revocation aborts active request");
  stream.resolve({ status: "ok", result, attempt: 1 }); await pending;
  assert(applied === 2 && get("copy").disabled, "Revoked request cannot publish response");
  save = deferred(); pending = submit(); panel.clear(); save.resolve("ok"); await pending;
  assert(get("save").disabled && label("status") === "AI request and output cleared.", "Clear data supersedes settings feedback");
  panel.finishClear(); await flush(); assert(!get("save").disabled, "Settings restored after clear data");
  const staleRead = deferred(); readGate = staleRead;
  settingsChange.fire({ [settingsKey]: {} }, "session");
  readGate = undefined; settings.model = "gemini-latest";
  settingsChange.fire({ [settingsKey]: {} }, "session"); await flush();
  staleRead.resolve({ enabled: false, model: "gemini-stale", key: "" }); await flush();
  assert(get("model").value === "gemini-latest" && !get("save").disabled, "Out-of-order settings read cannot overwrite current controls");
  const previousSaves = saves;
  await get("settings").listeners.submit({ isTrusted: false, preventDefault() {} });
  assert(saves === previousSaves, "Untrusted settings submissions rejected");

  // Clearing stored data must not allow overlapping browser permission prompts.
  permission = deferred(); pending = click("permission");
  const promptCount = permissionRequests;
  panel.clear(); panel.finishClear(); await flush();
  const overlappingPrompt = click("permission");
  assert(get("permission").disabled && permissionRequests === promptCount, "Clear-data retains settings guard until permission prompt settles");
  access = true; permission.resolve(true); await pending; await overlappingPrompt; await flush();
  assert(!get("save").disabled && state("permission") !== "success", "Superseded permission outcome cannot publish a new success");

  // Permission state can change while the post-action refresh is pending longer than the feedback timer.
  access = false; permissionRemoved.fire({ origins: [origin] }); await flush();
  permission = deferred(); pending = click("permission"); readGate = deferred();
  permission.resolve(true); await pending; expireTimers();
  readGate.resolve({ ...settings }); await flush(); readGate = undefined;
  assert(!get("permission").disabled && !label("availability").includes("Gemini access granted."), "Expired feedback timer cannot hide a revoked grant outcome");

  // An old clipboard operation can outlive a cleared response and a newer validated response.
  access = true; settings.enabled = true; settings.key = "FAKE.KEY";
  settingsChange.fire({ [settingsKey]: {} }, "session"); await flush();
  await panel.prepare(target("verification")); pending = click("send"); await flush();
  stream.onUpdate({ type: "attempt", attempt: 1 }); stream.resolve({ status: "ok", result, attempt: 1 }); await pending;
  clipboard = deferred(); const oldCopy = click("copy"); const copyCount = copies;
  await click("clear"); await panel.prepare(target("reference-import")); pending = click("send"); await flush();
  stream.onUpdate({ type: "attempt", attempt: 1 }); stream.resolve({ status: "ok", result, attempt: 1 }); await pending;
  const overlappingCopy = click("copy");
  assert(get("copy").disabled && copies === copyCount, "New response cannot start a second clipboard write while an old write is pending");
  clipboard.resolve(); await oldCopy; await overlappingCopy;
  assert(!get("copy").disabled && label("status").includes("References"), "Old clipboard completion enables current Copy without changing current status");

  // Credential removal and successful disable invalidate active requests, even with late results.
  await panel.prepare(target("verification")); pending = click("send"); await flush();
  stream.onUpdate({ type: "attempt", attempt: 1 }); const removingStream = stream;
  removal = deferred(); const removing = click("remove-key");
  assert(removingStream.signal.aborted, "Removing credentials immediately aborts streaming");
  removal.resolve(); await removing; await flush();
  removingStream.resolve({ status: "ok", result, attempt: 1 }); await pending;
  assert(get("copy").disabled && get("send").disabled, "Removed key cannot accept an old result or send new metadata");
  settings.key = "FAKE.KEY"; settingsChange.fire({ [settingsKey]: {} }, "session"); await flush();
  await panel.prepare(target("verification")); pending = click("send"); await flush();
  const disablingStream = stream; stream.onUpdate({ type: "attempt", attempt: 1 });
  get("enabled").checked = false; save = deferred(); const disabling = submit();
  save.resolve("ok"); await disabling; await flush();
  assert(disablingStream.signal.aborted && get("send").disabled, "Saving disabled Gemini settings aborts streaming and prevents sends");
  disablingStream.resolve({ status: "ok", result, attempt: 1 }); await pending;
  assert(get("copy").disabled && !get("final").open, "Disabled Gemini cannot publish stale output");
  settings.enabled = true; settingsChange.fire({ [settingsKey]: {} }, "session"); await flush();

  // The live form may change after service validation, before panel application.
  let liveStructure = structure;
  await panel.prepare({ ...target("verification"), load: async () => liveStructure });
  pending = click("send"); await flush(); const beforeLateResult = applied;
  stream.onUpdate({ type: "attempt", attempt: 1 }); liveStructure = { ...structure, scope: "changed-form" };
  stream.resolve({ status: "ok", result, attempt: 1 }); await pending;
  assert(applied === beforeLateResult && get("copy").disabled && !get("final").open, "Live form changes after service completion prevent panel application");

  // An invalidation while the final local context check is pending wins over the response.
  const finalCheck = deferred(); let loadCount = 0;
  await panel.prepare({ ...target("reference-import"), load: async () => ++loadCount === 1 ? structure : finalCheck.promise });
  pending = click("send"); await flush(); const beforeInvalidation = applied;
  stream.onUpdate({ type: "attempt", attempt: 1 }); stream.resolve({ status: "ok", result, attempt: 1 }); await flush();
  settings.enabled = false; settingsChange.fire({ [settingsKey]: {} }, "session"); await flush();
  finalCheck.resolve(structure); await pending;
  assert(loadCount === 2 && applied === beforeInvalidation && get("copy").disabled, "Settings invalidation during the final panel check discards the result");
  settings.enabled = true; settingsChange.fire({ [settingsKey]: {} }, "session"); await flush();

  // A browser change notification can arrive after the final context read.
  // The panel must verify current configuration before publishing the result.
  for (const change of ["credential", "permission"]) {
    const publicationCheck = deferred(); let publicationReads = 0;
    const previousSettings = { ...settings }, previousAccess = access;
    await panel.prepare({ ...target("verification"), load: async () => ++publicationReads === 1 ? structure : publicationCheck.promise });
    pending = click("send"); await flush(); const beforePublication = applied;
    stream.onUpdate({ type: "attempt", attempt: 1 }); stream.resolve({ status: "ok", result, attempt: 1 }); await flush();
    if (change === "credential") settings.key = "NEW.FICTIONAL.KEY";
    else access = false;
    // Simulate a committed browser change whose notification is still queued.
    publicationCheck.resolve(structure); await pending;
    assert(publicationReads === 2 && applied === beforePublication && get("copy").disabled && !get("final").open,
      `Late ${change} change without a delivered notification cannot publish a stale result`);
    settings = previousSettings; access = previousAccess;
    settingsChange.fire({ [settingsKey]: {} }, "session"); permissionAdded.fire({ origins: [origin] }); await flush();
  }
  for (const action of ["fail", "cancel"]) {
    await panel.prepare(target("verification")); pending = click("send"); await flush(); const beforeConfigCheck = applied;
    readGate = deferred();
    stream.onUpdate({ type: "attempt", attempt: 1 }); stream.resolve({ status: "ok", result, attempt: 1 }); await flush();
    if (action === "fail") readGate.reject(new Error("fixture configuration read failure"));
    else { await click("cancel"); readGate.resolve({ ...settings }); }
    await pending; readGate = undefined;
    assert(applied === beforeConfigCheck && get("copy").disabled && !get("final").open
      && label("status").includes(action === "fail" ? "Could not recheck Gemini settings" : "AI request cancelled"),
      `Final configuration recheck handles ${action} without publishing output`);
  }

  await panel.prepare(target("unknown")); pending = click("send"); await flush();
  assert(stream.allowSharedTargets === false, "An unrecognized owner cannot enable shared targets");
  await click("cancel"); stream.resolve({ status: "cancelled", message: "AI request cancelled." }); await pending;

  const originalSettings = { ...settings };
  settings.model = "gemini-fixture"; settings.key = "fixture";
  settingsChange.fire({ [settingsKey]: {} }, "session"); await flush();
  await panel.prepare(target("verification")); pending = click("send"); await flush();
  assert(!label("task").includes(settings.key), "Task display cannot expose a credential that overlaps the model ID");
  stream.resolve({ status: "config", message: "Check Gemini settings." }); await pending;
  settings = originalSettings; settingsChange.fire({ [settingsKey]: {} }, "session"); await flush();
  fakeWindow.fire("pagehide"); assert(timers.size === 0, "Feedback timers cleaned on page exit");

  // Exercise the actual storage helpers, request contract, and lifecycle with mocked APIs and SSE.
  assert(await service.saveAISettings({ enabled: true, model: "gemini-fixture", key: "  FAKE.key/fixture+opaque  " }) === "ok", "Actual storage accepts opaque dotted keys");
  assert(accessLevel === "TRUSTED_CONTEXTS" && (await service.readAISettings()).key === "FAKE.key/fixture+opaque", "Actual key storage is trusted session-only and trims surrounding whitespace");
  assert(await service.saveAISettings({ enabled: true, model: "gemini-fixture", key: "FAKE\nKEY" }) === "key", "Actual storage rejects embedded whitespace");
  assert(await service.saveAISettings({ enabled: false, model: "gemini-fixture" }) === "ok" && (await service.readAISettings()).key === "FAKE.key/fixture+opaque", "Disabling Gemini keeps the stored credential until explicitly removed");
  await service.removeAIKey();
  assert(!(await service.readAISettings()).key, "Actual Remove key clears the session credential");
  const reviewText = service.prepareMappingMetadata(structure).reviewText;
  const updates = []; let fetches = 0;
  function response(answer) {
    const parts = Array.isArray(answer) ? answer : [answer];
    const chunks = parts.flatMap((text, index) => {
      const frame = Uint8Array.from("data: " + JSON.stringify({ candidates: [{ index: 0, content: { parts: [{ text }] }, finishReason: index === parts.length - 1 ? "STOP" : undefined }] }) + "\n\n", char => char.charCodeAt(0));
      return [frame.slice(0, 15), frame.slice(15)];
    });
    return { ok: true, status: 200, headers: { get: () => "text/event-stream" }, body: { getReader: () => ({
      read: async () => chunks.length ? { done: false, value: chunks.shift() } : { done: true },
      cancel: async () => {}, releaseLock() {}
    }) } };
  }
  const request = overrides => service.streamMapping({ reviewText, settings, signal: new Abort().signal,
    isCurrent: async () => true, permission: async () => true, readSettings: async () => settings,
    retryDelay: 0, fetchRequest: async () => response(JSON.stringify(result)), ...overrides });
  const outcome = await request({ onUpdate: update => updates.push(update.type),
    fetchRequest: async () => response(++fetches === 1 ? "bad" : JSON.stringify(result)) });
  assert(outcome.status === "ok" && fetches === 2, "Service retries invalid output and accepts valid stream");
  assert(updates.join(",") === "attempt,text,validating,rejected,attempt,text,validating", "Actual service emits validation phase per completed stream");
  for (const status of [401, 403]) {
    let attempts = 0;
    const rejected = await request({ fetchRequest: async () => { attempts++; return { ok: false, status }; } });
    assert(rejected.status === "auth" && attempts === 1, `HTTP ${status} is terminal without retry`);
  }
  fetches = 0;
  const exhausted = await request({ fetchRequest: async () => { fetches++; return response("{}"); } });
  assert(exhausted.status === "exhausted" && fetches === 4, "Actual service uses at most four attempts");
  const cancelRetry = new Abort(); fetches = 0;
  const cancelled = await request({ signal: cancelRetry.signal, onUpdate: update => { if (update.type === "rejected") cancelRetry.abort(); },
    fetchRequest: async () => { fetches++; return response("bad"); } });
  assert(cancelled.status === "cancelled" && fetches === 1, "Actual cancellation during retry waiting prevents another request");
  const cancelStream = new Abort(); let streamSignal, textUpdates = 0;
  const interrupted = await request({ signal: cancelStream.signal, onUpdate: update => {
    if (update.type === "text") { textUpdates++; cancelStream.abort(); }
  }, fetchRequest: async (_url, options) => { streamSignal = options.signal; return response(["{", JSON.stringify(result).slice(1)]); } });
  assert(interrupted.status === "cancelled" && streamSignal.aborted && textUpdates === 1, "Actual cancellation aborts streaming and suppresses later fragments");
  let reads = 0;
  const disabledDuringValidation = await request({ readSettings: async () => ++reads === 1 ? settings : { ...settings, enabled: false } });
  assert(disabledDuringValidation.status === "settings", "Actual service rechecks disabled settings before accepting validated output");
  reads = 0;
  assert((await request({ permission: async () => ++reads === 1 })).status === "permission", "Actual service rechecks permission after validation");
  reads = 0;
  assert((await request({ isCurrent: async () => ++reads === 1 })).status === "stale", "Actual service rechecks context after validation");
  const privateStructure = { ...structure, sources: [{ ...structure.sources[0], id: "918273645", value: "FICTIONAL_FORM_VALUE" }],
    targets: [{ ...structure.targets[0], id: "private-local-target", value: "FICTIONAL_REFERENCE_VALUE" }], profileName: "FICTIONAL_PROFILE" };
  const approved = service.prepareMappingMetadata(privateStructure).reviewText;
  const excluded = ["918273645", "private-local-target", "FICTIONAL_FORM_VALUE", "FICTIONAL_REFERENCE_VALUE", "FICTIONAL_PROFILE"];
  assert(excluded.every(value => !approved.includes(value)), "Metadata preview excludes values and local identifiers");
  const privateRequest = await request({ reviewText: approved, fetchRequest: async (url, options) => {
    const body = JSON.parse(options.body);
    assert(url === origin.slice(0, -1) + `v1beta/models/${settings.model}:streamGenerateContent?alt=sse` && options.headers.values["x-goog-api-key"] === settings.key, "Fixed Gemini endpoint and key header preserved");
    assert(excluded.every(value => !options.body.includes(value)) && !options.body.includes(settings.key) && !url.includes(settings.key), "Request body and URL exclude private values and key");
    assert(body.contents[0].parts[0].text.endsWith(approved) && options.credentials === "omit" && options.redirect === "error", "Fetch uses reviewed metadata and existing transport security controls");
    assert(!body.generationConfig.responseSchema && !body.generationConfig.responseJsonSchema, "Existing prompt-based response contract preserved");
    return response(JSON.stringify(result));
  } });
  assert(privateRequest.status === "ok", "Mocked privacy-preserving request completes");
  let emitted = "";
  const echoed = await request({ fetchRequest: async () => response(["{\"reason\":\"FAKE.", "KEY\"}"]),
    onUpdate: update => { if (update.type === "text") emitted += update.text; } });
  assert(echoed.status === "secret" && !emitted.includes("FAKE."), "Split credential echo is excluded from streamed output");
  assert(unexpectedFetches === 0, "All service requests use explicit mocks; settings perform no fetch");
  assert(css.includes("button:enabled:active") && css.includes('data-feedback="loading"') && css.includes("var(--success-bg)") && css.includes("var(--danger-bg)"), "Theme-based visual states");
  assert(html.includes('id="ai-status" role="status"') && html.includes('id="ai-availability" role="status"'), "Live status regions preserved");
  assert(css.includes(":focus-visible") && html.includes('id="ai-save" type="submit"') && html.includes('id="ai-key" type="password" autocomplete="off"'), "Native keyboard focus and masked key input preserved");
  const themeSelect = {}, themedDocument = { documentElement: { dataset: {} } }, systemTheme = { matches: false };
  const applyTheme = new Function("themeSelect", "document", "systemTheme", panelSource.slice(panelSource.indexOf("function applyTheme("), panelSource.indexOf('applyTheme("system");')) + "\nreturn applyTheme;")(themeSelect, themedDocument, systemTheme);
  for (const [choice, dark, expected] of [["light", false, "light"], ["dark", false, "dark"], ["system", false, "light"], ["system", true, "dark"]]) {
    systemTheme.matches = dark; applyTheme(choice);
    assert(themedDocument.documentElement.dataset.theme === expected && themeSelect.value === choice, `Theme resolves ${choice} to ${expected}`);
  }
  for (const token of ["accent-surface", "accent-text", "success-bg", "success", "danger-bg", "danger", "focus"]) {
    assert(theme.split(`--${token}:`).length === 3, `Feedback theme token ${token} is defined in both themes`);
  }
  const manifest = JSON.parse(manifestText);
  assert(manifest.version === "1.4.3" && manifest.manifest_version === 3, "Approved release version and Manifest V3");
  assert(manifest.permissions.join(",") === "sidePanel,storage,activeTab,scripting,contextMenus" && manifest.optional_host_permissions.join(",") === origin, "Existing permissions and sole optional Gemini origin preserved");
  assert(manifest.content_security_policy.extension_pages === "script-src 'self'; object-src 'self'; connect-src https://generativelanguage.googleapis.com;", "Existing extension CSP preserved");
  return checks;
}

if (typeof require === "function") {
  const fs = require("node:fs"), path = require("node:path");
  const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  runTests(...["sidepanel.js", "ai-service.js", "features/reference-schema.js", "sidepanel.html", "sidepanel.css", "theme.css", "manifest.json"].map(read))
    .then(count => console.log(`${count} focused mocked checks passed.`))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}

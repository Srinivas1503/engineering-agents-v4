import {
  DEFAULT_PANEL_SECTION, EXCLUSIONS_KEY, MAX_EXCLUSIONS_TEXT, PAGE_PREFIX, PANEL_SECTION_KEY, QUICK_ACTIONS_KEY,
  RECORD_PREFIX, REFERENCES_KEY, REFERENCE_TEMPLATES_KEY, SAVED_MAPPINGS_KEY, THEME_KEY
} from "./storage.js";
import { calculatorErrors, setupCalculator } from "./features/calculator.js";
import { setupReferences } from "./features/references.js";
import { setupReferenceImport } from "./features/reference-import.js";
import { setupVerification } from "./features/verification.js";
import { setupFieldMapping } from "./features/field-mapping.js";
import { setupFormDifferences } from "./features/form-differences.js";
import {
  AI_SETTINGS_KEY, GEMINI_PERMISSION, MAX_AI_ATTEMPTS, hasGeminiPermission, prepareMappingMetadata,
  normalizeKey, readAISettings, removeAIKey, saveAISettings, streamMapping, withAISettingsLock
} from "./ai-service.js";

const themeSelect = document.querySelector("#theme");
const themeStatus = document.querySelector("#theme-status");
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
let themeRequest = 0;
let savingTheme = false;

function applyTheme(theme) {
  themeSelect.value = theme;
  document.documentElement.dataset.theme = theme === "system"
    ? (systemTheme.matches ? "dark" : "light")
    : theme;
}

applyTheme("system");
systemTheme.addEventListener("change", () => {
  if (themeSelect.value === "system") applyTheme("system");
});

async function refreshTheme(saveFailed = false) {
  if (savingTheme) return;
  const request = ++themeRequest;
  const reply = await send({ type: "read-theme" });
  if (request !== themeRequest) return;
  if (reply.status === "ok") applyTheme(reply.theme);
  themeStatus.textContent = saveFailed ? "Could not save the theme."
    : reply.status !== "ok" ? "Could not load the saved theme." : "";
}

themeSelect.addEventListener("change", async () => {
  const request = ++themeRequest;
  const theme = themeSelect.value;
  savingTheme = true;
  applyTheme(theme);
  themeStatus.textContent = "";
  const reply = await send({ type: "save-theme", theme });
  if (request !== themeRequest) return;
  savingTheme = false;
  await refreshTheme(reply.status !== "ok");
});

const connectButton = document.querySelector("#connect");
const newRecord = document.querySelector("#new-record");
const confirmProfile = document.querySelector("#confirm-record-profile");
const recordStatus = document.querySelector("#record-status");
let recordTarget;
let recordBusy = false;
let resetCalculator = () => {};
const connectionIndicator = document.querySelector("#connection-indicator");
const pageStatus = document.querySelector("#page-status");
const settingsStatus = document.querySelector("#settings-status");
const exclusionsInput = document.querySelector("#exclusions");
const saveButton = document.querySelector("#save-exclusions");
const clearButton = document.querySelector("#clear-data");
const quickActionsToggle = document.querySelector("#quick-actions-enabled");
const quickActionsStatus = document.querySelector("#quick-actions-status");
let quickActionsSaving = false;
let quickActionsRequest = 0;
const windowId = (await chrome.windows.getCurrent()).id;
const closePanel = document.querySelector("#close-panel");
const panelStatus = document.querySelector("#panel-status");
if (Number.isInteger(windowId) && windowId >= 0 && typeof chrome.sidePanel?.close === "function") {
  closePanel.hidden = false;
  closePanel.addEventListener("click", async () => {
    if (closePanel.disabled) return;
    closePanel.disabled = true;
    panelStatus.textContent = "";
    try {
      await chrome.sidePanel.close({ windowId });
    } catch {
      panelStatus.textContent = "Could not close Form Helper. Use Chrome’s native close button.";
    } finally {
      closePanel.disabled = false;
    }
  });
}

let pageRequest = 0;
let activeTabId;
let savedExclusions = "";
exclusionsInput.maxLength = MAX_EXCLUSIONS_TEXT;

const navigation = [...document.querySelectorAll("[data-section]")];
let sectionChanged = false;
const panelContent = document.querySelector("#panel-content");
const calculator = document.querySelector("#calculator");
const references = document.querySelector("#references");
const verification = document.querySelector("#verification");
const differences = document.querySelector("#form-differences");
const aiResponse = document.querySelector("#ai-response");
const sectionTitle = document.querySelector("#section-title");
function showSection(section) {
  const button = navigation.find(item => item.dataset.section === section);
  if (!button || button.hasAttribute("aria-current")) return;
  for (const item of navigation) item.removeAttribute("aria-current");
  button.setAttribute("aria-current", "true");
  sectionTitle.textContent = button.getAttribute("aria-label");
  calculator.hidden = section !== "calculator";
  references.hidden = section !== "references";
  verification.hidden = section !== "verification";
  differences.hidden = section !== "differences";
  aiResponse.hidden = section !== "ai";
  formPanel.setOpen(!differences.hidden);
  panelContent.scrollTop = 0;
}

function resetSection() {
  sectionChanged = true;
  showSection(DEFAULT_PANEL_SECTION);
  panelStatus.textContent = "";
}

async function send(message) {
  try {
    return await chrome.runtime.sendMessage(message) ?? { status: "error" };
  } catch {
    return { status: "error" };
  }
}

const referencePanel = setupReferences(send, () => ({ windowId, tabId: activeTabId }));
const verificationPanel = setupVerification(send, () => ({ windowId, tabId: activeTabId }));
const aiPanel = setupAIResponse();
const referenceImport = setupReferenceImport(send, () => ({ windowId, tabId: activeTabId }), aiPanel);
const fieldMappingPanel = setupFieldMapping(send, () => ({ windowId, tabId: activeTabId }), aiPanel);
const formPanel = setupFormDifferences(send, () => ({ windowId, tabId: activeTabId }));

function setupAIResponse() {
  const get = id => aiResponse.querySelector("#ai-" + id);
  const settingsForm = get("settings"), enabled = get("enabled"), model = get("model"), key = get("key");
  const save = get("save");
  const availability = get("availability"), permissionButton = get("permission"), removeKey = get("remove-key");
  const preview = get("preview"), metadataView = get("metadata"), submit = get("send");
  const status = get("status"), task = get("task"), cancel = get("cancel"), clear = get("clear"), copy = get("copy");
  const attempts = get("attempts"), streaming = get("streaming"), final = get("final"), json = get("json"), mappings = get("mappings");
  const keyError = "Enter a Gemini API key without embedded whitespace or control characters.";
  let job, ready = false, configRevision = 0, savedOutput;
  let settingsOperation, settingsRefreshing = false, clearingSettings = false;
  let hasKey, hasAccess = false, savedSettingsDraft, settingsNotice, settingsFocus;
  let copying = false;
  const feedback = new Map([save, removeKey, permissionButton, submit, cancel, clear, copy]
    .map(button => [button, { label: button.textContent }]));

  function buttonFeedback(button, state, label) {
    const entry = feedback.get(button);
    clearTimeout(entry.timer);
    button.textContent = label ?? entry.label;
    if (state) button.dataset.feedback = state;
    else delete button.dataset.feedback;
    button.setAttribute("aria-busy", String(state === "loading"));
    if (state === "success" || state === "error") {
      entry.timer = setTimeout(() => {
        buttonFeedback(button);
        if (button === submit && (!job || job.finished)) button.hidden = true;
      }, 2000);
    }
  }

  function restoreActionFocus(control) {
    if (!aiResponse.hidden && document.hasFocus() && document.activeElement === document.body) {
      control.focus({ preventScroll: true });
    }
  }

  function updateSettingsControls() {
    const busy = Boolean(settingsOperation) || settingsRefreshing || clearingSettings;
    if (busy && !settingsFocus && settingsForm.contains(document.activeElement)) settingsFocus = document.activeElement;
    save.disabled = enabled.disabled = model.disabled = key.disabled = busy;
    removeKey.disabled = busy || hasKey === false;
    permissionButton.disabled = busy || hasAccess;
    submit.disabled = busy || !ready || !job?.prepared || job.running || job.finished;
    if (!busy && settingsFocus) {
      const previous = settingsFocus;
      settingsFocus = undefined;
      restoreActionFocus(previous.disabled ? save : previous);
    }
  }

  function resetOutput(message) {
    const previous = job;
    job = undefined;
    previous?.controller.abort();
    previous?.target.clear();
    preview.hidden = true;
    metadataView.textContent = task.textContent = json.textContent = "";
    attempts.replaceChildren();
    mappings.replaceChildren();
    final.open = false;
    savedOutput = undefined;
    for (const button of [submit, cancel, clear, copy]) buttonFeedback(button);
    submit.hidden = true;
    submit.disabled = copy.disabled = cancel.disabled = clear.disabled = true;
    status.textContent = message;
  }

  function invalidate(owner) {
    if (job && (!owner || job.target.owner === owner)) {
      resetOutput("The mapping context changed. Prepare the request again.");
    }
  }

  async function refreshSettings() {
    if (settingsOperation || clearingSettings) return;
    const revision = ++configRevision;
    settingsRefreshing = true;
    updateSettingsControls();
    try {
      const [settings, granted] = await Promise.all([readAISettings(), hasGeminiPermission()]);
      if (revision !== configRevision) return;
      const hasDraft = savedSettingsDraft && (enabled.checked !== savedSettingsDraft.enabled || model.value !== savedSettingsDraft.model);
      const storedSettingsChanged = savedSettingsDraft && (settings.enabled !== savedSettingsDraft.enabled
        || settings.model !== savedSettingsDraft.model || (hasKey !== undefined && hasKey !== Boolean(settings.key)));
      if (!hasDraft) {
        enabled.checked = settings.enabled;
        model.value = settings.model;
      }
      savedSettingsDraft = { enabled: settings.enabled, model: settings.model };
      key.placeholder = settings.key ? "Session key saved" : "";
      hasKey = Boolean(settings.key);
      hasAccess = granted;
      // Keep the operation result independent of the button's temporary label.
      if (settingsNotice?.button === permissionButton && settingsNotice.success !== hasAccess) {
        if (hasAccess) {
          settingsNotice = undefined;
          buttonFeedback(permissionButton);
        } else {
          settingsNotice = { button: permissionButton, success: false, message: "Gemini access is no longer granted." };
          buttonFeedback(permissionButton, "error", "Access unavailable");
        }
      }
      if (settingsNotice?.success && ((settingsNotice.button === removeKey && hasKey)
        || (settingsNotice.button === save && storedSettingsChanged))) {
        buttonFeedback(settingsNotice.button);
        settingsNotice = undefined;
      }
      ready = settings.enabled && Boolean(settings.key && settings.model) && granted;
      const availabilityMessage = ready ? "Configured to send reviewed metadata." : !settings.enabled ? "Gemini suggestions are off."
        : !settings.model || !settings.key ? "Save a model ID and a Gemini API key."
          : "Grant access to Gemini to send reviewed metadata.";
      availability.textContent = [settingsNotice?.message, availabilityMessage].filter(Boolean).join(" ");
    } catch {
      if (revision !== configRevision) return;
      ready = false;
      hasKey = undefined;
      hasAccess = false;
      savedSettingsDraft ??= { enabled: enabled.checked, model: model.value };
      availability.textContent = [settingsNotice?.message, "Could not read Gemini settings."].filter(Boolean).join(" ");
    } finally {
      if (revision === configRevision) {
        settingsRefreshing = false;
        updateSettingsControls();
      }
    }
  }

  function beginSettings(button, label) {
    if (settingsOperation || settingsRefreshing || clearingSettings || button.disabled) return;
    const operation = {};
    settingsOperation = operation;
    settingsNotice = undefined;
    for (const control of [save, removeKey, permissionButton]) buttonFeedback(control);
    buttonFeedback(button, "loading", label);
    availability.textContent = label;
    updateSettingsControls();
    return operation;
  }

  function finishSettings(operation, button, success, label, message) {
    if (settingsOperation !== operation) return;
    settingsOperation = undefined;
    if (!operation.superseded) {
      settingsNotice = { button, success, message };
      buttonFeedback(button, success ? "success" : "error", label);
      availability.textContent = message;
    }
    void refreshSettings();
  }

  // Validate the pasted credential before the password input strips line breaks.
  key.addEventListener("paste", event => {
    if (key.disabled) return;
    const pasted = event.clipboardData?.getData("text/plain");
    if (!pasted) return;
    const candidate = key.value.slice(0, key.selectionStart) + pasted + key.value.slice(key.selectionEnd);
    if (!normalizeKey(candidate)) {
      event.preventDefault();
      settingsNotice = { message: keyError };
      availability.textContent = keyError;
    }
  });
  settingsForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!event.isTrusted) return;
    const operation = beginSettings(save, "Saving...");
    if (!operation) return;
    try {
      const result = await saveAISettings({ enabled: enabled.checked, model: model.value.trim(), key: key.value || undefined });
      if (settingsOperation !== operation) return;
      if (result === "ok") {
        if (!operation.superseded) {
          key.value = "";
          savedSettingsDraft = undefined;
          invalidate();
        }
        finishSettings(operation, save, true, "Settings saved", "Settings saved for this browser session. Gemini checks the API key during a reviewed request.");
      } else finishSettings(operation, save, false, "Save failed", result === "model" ? "Enter a Gemini model ID starting with gemini-." : keyError);
    } catch {
      finishSettings(operation, save, false, "Save failed", "Could not save Gemini settings.");
    }
  });
  removeKey.addEventListener("click", async event => {
    if (!event.isTrusted) return;
    const operation = beginSettings(removeKey, "Removing key...");
    if (!operation) return;
    key.value = "";
    ready = false;
    invalidate();
    try {
      await removeAIKey();
      finishSettings(operation, removeKey, true, "Key removed", "Gemini API key removed from this browser session.");
    } catch {
      finishSettings(operation, removeKey, false, "Remove failed", "Could not remove the Gemini key.");
    }
  });
  permissionButton.addEventListener("click", async event => {
    if (!event.isTrusted) return;
    const operation = beginSettings(permissionButton, "Requesting access...");
    if (!operation) return;
    let granted = false;
    try { granted = await chrome.permissions.request({ origins: [GEMINI_PERMISSION] }); } catch { /* Show denial below. */ }
    finishSettings(operation, permissionButton, granted, granted ? "Access granted" : "Access denied",
      granted ? "Gemini access granted. Review metadata before sending a request." : "Gemini access was not granted.");
  });

  async function prepare(target) {
    sectionChanged = true;
    showSection("ai");
    void send({ type: "save-panel-choice", key: PANEL_SECTION_KEY, value: "ai" });
    if (job && !job.finished) return;
    resetOutput("Preparing metadata for review…");
    const taskLabel = [target.task ?? "Verification mapping", target.contextLabel].filter(Boolean).join(" · ");
    task.textContent = taskLabel;
    cancel.disabled = clear.disabled = false;
    const current = { id: crypto.randomUUID(), target, taskLabel, controller: new AbortController() };
    job = current;
    streaming.open = true;
    const structure = await target.load().catch(() => ({ status: "error" }));
    if (job !== current) return;
    const prepared = structure.status === "ok" && prepareMappingMetadata(structure);
    if (!prepared) {
      const destination = target.owner === "reference-import" ? "References" : "Verification";
      resetOutput({
        "incomplete-form": `The form structure could not be read completely. Refresh fields in ${destination}.`,
        ok: "No unresolved fields and usable reference targets have metadata approved for Gemini. Use the local mapping controls."
      }[structure.status] ?? `Could not prepare this form. Refresh fields in ${destination} and try again.`);
      return;
    }
    current.prepared = prepared;
    current.scope = structure.scope;
    metadataView.textContent = prepared.reviewText;
    status.textContent = "Review the metadata before sending.";
    preview.hidden = false;
    submit.hidden = false;
    updateSettingsControls();
    metadataView.focus();
  }

  submit.addEventListener("click", async event => {
    if (!event.isTrusted) return;
    const current = job;
    if (submit.disabled || !ready || !current?.prepared || current.running || current.finished) return;
    current.running = true;
    submit.disabled = true;
    buttonFeedback(submit, "loading", "Sending reviewed metadata...");
    const { target, scope, prepared, controller } = current;
    const isCurrent = async () => {
      if (job !== current || controller.signal.aborted) return false;
      const structure = await target.load();
      if (job !== current || structure.status !== "ok" || structure.scope !== scope) return false;
      return prepareMappingMetadata(structure)?.reviewText === prepared.reviewText;
    };
    let currentAttempt;
    function onUpdate(update) {
      if (job !== current) return;
      if (update.type === "attempt") {
        preview.hidden = true;
        const entry = document.createElement("details");
        entry.open = true;
        const heading = document.createElement("summary");
        heading.textContent = `Attempt ${update.attempt} of ${MAX_AI_ATTEMPTS} · Unvalidated`;
        const content = document.createElement("pre");
        content.tabIndex = 0;
        content.setAttribute("aria-label", "Unvalidated streamed answer");
        const text = document.createTextNode("");
        content.append(text);
        entry.append(heading, content);
        attempts.append(entry);
        currentAttempt = { entry, heading, text, number: update.attempt };
        status.textContent = `Attempt ${update.attempt} of ${MAX_AI_ATTEMPTS}: waiting for Gemini’s response…`;
        buttonFeedback(submit, "loading", "Waiting for response...");
      } else if (update.type === "text") {
        if (currentAttempt.text.length === 0 && !currentAttempt.validating) {
          status.textContent = `Attempt ${update.attempt} of ${MAX_AI_ATTEMPTS}: streaming response…`;
          buttonFeedback(submit, "loading", "Streaming response...");
        }
        currentAttempt.text.appendData(update.text);
      } else if (update.type === "validating") {
        currentAttempt.validating = true;
        status.textContent = `Attempt ${update.attempt} of ${MAX_AI_ATTEMPTS}: validating response…`;
        buttonFeedback(submit, "loading", "Validating response...");
      } else if (update.type === "rejected") {
        if (currentAttempt?.number === update.attempt) {
          currentAttempt.heading.textContent = `Attempt ${update.attempt} of ${MAX_AI_ATTEMPTS} rejected · ${update.message}`;
          currentAttempt.entry.open = false;
        }
        const retrying = update.attempt < MAX_AI_ATTEMPTS;
        const delay = Number.isFinite(update.retryInMs) ? ` in ${Math.ceil(update.retryInMs / 100) / 10} seconds` : "";
        status.textContent = `Attempt ${update.attempt} of ${MAX_AI_ATTEMPTS} failed. ${update.message}`
          + (retrying ? ` Waiting to retry (attempt ${update.attempt + 1} of ${MAX_AI_ATTEMPTS})${delay}…` : "");
        if (retrying) buttonFeedback(submit, "loading", "Waiting to retry...");
      }
    }
    status.textContent = "Checking this form and reference profile…";
    let outcome, settings;
    try {
      settings = await readAISettings();
      if (job !== current) return;
      const modelLabel = settings.model && (!settings.key || !settings.model.includes(settings.key)) ? settings.model : "";
      task.textContent = current.taskLabel + (modelLabel ? " · " + modelLabel : "");
      const binding = target.binding;
      const lockKey = JSON.stringify([binding.tabId, binding.documentId, binding.recordId, binding.formId,
        binding.profileId ?? binding.target?.profileId ?? scope]);
      outcome = await navigator.locks.request("form-helper-mapping:" + lockKey, { ifAvailable: true }, lock =>
        lock ? streamMapping({ reviewText: prepared.reviewText, settings, signal: controller.signal, isCurrent, onUpdate,
          allowSharedTargets: target.owner === "verification" })
          : { status: "busy", message: "A mapping request for this form is already running." });
    } catch {
      outcome = { status: "error", message: "Could not start the mapping request." };
    }
    if (job !== current) return;
    if (outcome.status === "ok") {
      status.textContent = "Checking the reviewed mapping context…";
      buttonFeedback(submit, "loading", "Checking context...");
      const stillCurrent = await isCurrent().catch(() => false);
      if (job !== current) return;
      if (!stillCurrent) outcome = { status: "stale", message: "The form or reference context changed. Prepare a new request." };
      else {
        // Storage and permission notifications can arrive after the final form
        // read. Check the committed configuration before publishing suggestions.
        try {
          const [latest, granted] = await Promise.all([readAISettings(), hasGeminiPermission()]);
          if (!granted) outcome = { status: "permission", message: "Gemini host access is required. Prepare the request again." };
          else if (!latest.enabled || latest.model !== settings.model || latest.key !== settings.key) {
            outcome = { status: "settings", message: "Gemini settings changed. Review the metadata before sending again." };
          }
        } catch {
          outcome = { status: "settings", message: "Could not recheck Gemini settings. Prepare the request again." };
        }
        if (job !== current) return;
      }
    }
    if (["stale", "settings", "secret", "safety", "permission", "cancelled"].includes(outcome.status)) {
      resetOutput(outcome.message);
      submit.hidden = false;
      buttonFeedback(submit, "error", "Request ended");
      return;
    }
    current.finished = true;
    preview.hidden = true;
    cancel.disabled = true;
    if (outcome.status !== "ok") {
      buttonFeedback(submit, "error", "Request failed");
      status.textContent = outcome.attempt && outcome.status !== "exhausted"
        ? `Attempt ${outcome.attempt} of ${MAX_AI_ATTEMPTS} failed. ${outcome.message}` : outcome.message;
      if (currentAttempt?.entry.open) {
        currentAttempt.heading.textContent = `Attempt ${currentAttempt.number} of ${MAX_AI_ATTEMPTS} · Unvalidated. ${outcome.message}`;
        currentAttempt.entry.open = false;
      }
      return;
    }
    const suggestions = new Map(outcome.result.mappings.map(item => [prepared.sourceIds.get(item.source), {
      referenceId: prepared.targetIds.get(item.target), reason: item.reason
    }]));
    if (!target.apply(scope, suggestions)) {
      invalidate();
      return;
    }
    currentAttempt.heading.textContent = `Attempt ${outcome.attempt} of ${MAX_AI_ATTEMPTS} · Validated`;
    currentAttempt.entry.open = false;
    streaming.open = false;
    savedOutput = JSON.stringify(outcome.result, null, 2);
    json.textContent = savedOutput;
    const sourceLabels = new Map(prepared.metadata.sources.map(field => [field.id, field.label ?? field.id]));
    const targetLabels = new Map(prepared.metadata.targets.map(field => [field.id, field.label ?? field.id]));
    mappings.replaceChildren(...[
      ...outcome.result.mappings.map(item => `${sourceLabels.get(item.source)} → ${targetLabels.get(item.target)}. ${item.reason}`),
      ...outcome.result.unresolved.map(id => sourceLabels.get(id) + " · Unresolved")
    ].map(label => {
      const row = document.createElement("li");
      row.textContent = label;
      return row;
    }));
    final.open = true;
    copy.disabled = copying;
    buttonFeedback(submit, "success", "Response validated");
    const destination = target.owner === "reference-import" ? "References" : "Verification";
    status.textContent = suggestions.size ? `Validated response. Review the suggestions in ${destination}.`
      : `Validated response. No mappings were suggested. Continue in ${destination} using the local mapping controls.`;
  });
  cancel.addEventListener("click", () => {
    if (cancel.disabled) return;
    resetOutput("AI request cancelled.");
    buttonFeedback(cancel, "success", "Request cancelled");
  });
  clear.addEventListener("click", () => {
    if (clear.disabled) return;
    resetOutput("AI response cleared.");
    buttonFeedback(clear, "success", "Response cleared");
  });
  copy.addEventListener("click", async event => {
    if (!event.isTrusted || copy.disabled || copying || !savedOutput) return;
    const current = job;
    const hadFocus = document.activeElement === copy;
    copying = true;
    copy.disabled = true;
    buttonFeedback(copy, "loading", "Copying response...");
    status.textContent = "Copying validated response…";
    try {
      await navigator.clipboard.writeText(savedOutput);
      if (job !== current) return;
      buttonFeedback(copy, "success", "Response copied");
      status.textContent = "Validated response copied.";
    } catch {
      if (job !== current) return;
      buttonFeedback(copy, "error", "Copy failed");
      status.textContent = "Could not copy the response.";
    } finally {
      copying = false;
      copy.disabled = !savedOutput;
      if (job === current && hadFocus && savedOutput) restoreActionFocus(copy);
    }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "session" && Object.hasOwn(changes, AI_SETTINGS_KEY)) {
      key.value = "";
      invalidate();
      refreshSettings();
    }
    if (area === "local" && (Object.hasOwn(changes, REFERENCE_TEMPLATES_KEY) || Object.hasOwn(changes, SAVED_MAPPINGS_KEY))) {
      invalidate();
    }
  });
  chrome.permissions.onRemoved.addListener(({ origins }) => {
    if (!origins?.includes(GEMINI_PERMISSION)) return;
    if (job) resetOutput("Gemini access was revoked.");
    hasAccess = ready = false;
    refreshSettings();
  });
  chrome.permissions.onAdded.addListener(({ origins }) => {
    if (origins?.includes(GEMINI_PERMISSION)) refreshSettings();
  });
  window.addEventListener("pagehide", () => {
    const previous = job;
    job = undefined;
    previous?.controller.abort();
    savedOutput = undefined;
    configRevision++;
    settingsOperation = undefined;
    settingsFocus = undefined;
    for (const entry of feedback.values()) clearTimeout(entry.timer);
  }, { once: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && job && !job.finished) resetOutput("AI request cancelled because the panel was hidden.");
  });
  resetOutput("Start from References or Verification to review suggested mappings.");
  refreshSettings();
  return { prepare, invalidate, prepareMetadata: prepareMappingMetadata, clear() {
    clearingSettings = true;
    if (settingsOperation) settingsOperation.superseded = true;
    configRevision++;
    settingsRefreshing = false;
    savedSettingsDraft = undefined;
    settingsNotice = undefined;
    for (const control of [save, removeKey, permissionButton]) buttonFeedback(control);
    availability.textContent = "Clearing stored data…";
    key.value = "";
    ready = false;
    resetOutput("AI request and output cleared.");
    updateSettingsControls();
  }, finishClear() {
    clearingSettings = false;
    if (settingsOperation) availability.textContent = "Waiting for the pending Gemini settings action to finish…";
    void refreshSettings();
  } };
}

async function refreshPage(type = "page-status") {
  const request = ++pageRequest;
  const tabId = activeTabId;
  const reply = await send({ type, windowId, tabId });
  if (request !== pageRequest) return;
  recordTarget = reply.status === "connected" && reply.documentId ? {
    tabId, windowId, documentId: reply.documentId, recordId: reply.recordId ?? null, profileId: reply.profile?.id
  } : undefined;
  newRecord.disabled = recordBusy || !recordTarget;
  confirmProfile.hidden = !reply.needsProfile || !reply.profile;
  confirmProfile.disabled = recordBusy;
  if (reply.needsProfile) {
    recordStatus.textContent = reply.profile ? "Confirm “" + reply.profile.name + "” before verifying this record."
      : "Choose a reference profile before verifying this record.";
  } else {
    recordStatus.textContent = "";
  }

  const eligibility = {
    "page-text": "Eligible page text.",
    field: "Eligible form field.",
    excluded: "Excluded field.",
    unknown: "Could not verify the selection source.",
    "calculator-added": "Number added to Calculator.",
    "calculator-invalid": calculatorErrors["invalid-number"],
    "calculator-range": calculatorErrors["out-of-range"],
    "calculator-full": calculatorErrors["list-full"],
    "calculator-error": calculatorErrors.error,
    "reference-staged": "Highlighted text is ready in References.",
    "reference-invalid": "Select nonempty text of up to 1,500 characters.",
    "verification-added": "Result added to Verification.",
    "verification-invalid": "Select nonempty text of up to 1,500 characters.",
    "verification-full": "The checklist is full. Remove a result before verifying another value.",
    "verification-error": "Could not verify the selection. Check the active reference profile.",
    "confirm-profile": "Confirm the reference profile before verifying this record.",
    "quick-copied": "Selection copied.",
    "quick-copy-unavailable": "Could not copy with Quick Actions. Use Chrome’s Copy command on the highlighted content."
  };
  const status = {
    connected: "Connected. Highlight text or a supported form value to use page actions.",
    disconnected: "Open Form Helper from the toolbar on this tab, then connect.",
    unavailable: "There is no active page to connect to.",
    "unsupported-page": "Chrome blocks access to this page. Switch to the local test file or a regular webpage.",
    "file-access-disabled": "Enable Allow access to file URLs in Form Helper’s extension details, then reopen the file.",
    "file-access-unavailable": "Open the file directly in Chrome. Click the pinned Form Helper icon on that tab, then connect again.",
    "tab-access-unavailable": "Click the pinned Form Helper icon on the target tab, then connect again. For local files, check Allow access to file URLs.",
    "connection-failed": "Could not connect to this document. Reload the page, open Form Helper from the toolbar, and try again.",
    error: "Could not check page access. Try connecting again."
  };
  const connectionState = {
    connected: "Connected",
    disconnected: "Not connected",
    unavailable: "Unavailable",
    "unsupported-page": "Unavailable"
  };
  connectionIndicator.dataset.state = Object.hasOwn(connectionState, reply.status) ? reply.status : "attention";
  connectionIndicator.textContent = connectionState[connectionIndicator.dataset.state] ?? "Needs attention";
  pageStatus.textContent = eligibility[reply.result] ?? status[reply.status] ?? status.error;
}

connectButton.addEventListener("click", async () => {
  aiPanel.invalidate();
  referenceImport.clear();
  connectButton.disabled = true;
  connectionIndicator.dataset.state = "checking";
  connectionIndicator.textContent = "Checking";
  pageStatus.textContent = "Connecting to the page…";
  await refreshPage("connect-page");
  await refreshPage();
  connectButton.disabled = false;
});

async function updateRecord(type) {
  if (!recordTarget || recordBusy || recordTarget.tabId !== activeTabId) return;
  const target = recordTarget;
  if (type === "new-record" && !window.confirm("Start a new record here? This clears the shared calculator and this tab’s verification, form comparisons, checkpoints and current selection.")) return;
  if (type === "new-record") aiPanel.invalidate();
  recordBusy = newRecord.disabled = confirmProfile.disabled = true;
  const reply = await send({ type, ...target, confirmed: true });
  try {
    if (reply.status === "ok" && type === "new-record" && activeTabId === target.tabId
      && recordTarget?.documentId === target.documentId) {
      resetCalculator({ keepOperation: true });
      referencePanel.clearCapture();
      referenceImport.clear();
      fieldMappingPanel.clearPage();
      verificationPanel.clearPage();
      formPanel.clearPage();
      await Promise.all([referencePanel.refresh(), verificationPanel.refresh(), formPanel.refresh()]);
    }
  } finally {
    recordBusy = false;
    await refreshPage();
  }
  if (reply.status !== "ok" && activeTabId === target.tabId) {
    recordStatus.textContent = "The page or record changed. Check the current page and try again.";
  }
}

newRecord.addEventListener("click", () => updateRecord("new-record"));
confirmProfile.addEventListener("click", () => updateRecord("confirm-record-profile"));

function applyExclusions(exclusions, replaceDraft) {
  const hasDraft = exclusionsInput.value !== savedExclusions;
  savedExclusions = exclusions.join("\n");
  if (replaceDraft || !hasDraft) exclusionsInput.value = savedExclusions;
}

async function refreshExclusions(replaceDraft = false) {
  const reply = await send({ type: "read-exclusions" });
  if (reply.status === "ok") {
    applyExclusions(reply.exclusions, replaceDraft);
  } else {
    settingsStatus.textContent = "Could not load field exclusions. Save a new list or clear stored data.";
  }
}

function setSettingsBusy(busy) {
  exclusionsInput.readOnly = busy;
  saveButton.disabled = busy;
  clearButton.disabled = busy;
}

async function refreshQuickActions() {
  if (quickActionsSaving) return;
  const request = ++quickActionsRequest;
  const reply = await send({ type: "read-quick-actions" });
  if (request !== quickActionsRequest) return;
  if (reply.status !== "ok") {
    quickActionsStatus.textContent = "Could not load the Quick Actions preference.";
    return;
  }
  quickActionsToggle.checked = reply.enabled;
  quickActionsToggle.disabled = false;
}

quickActionsToggle.addEventListener("change", async () => {
  quickActionsSaving = true;
  quickActionsRequest++;
  quickActionsToggle.disabled = true;
  const reply = await send({ type: "save-quick-actions", enabled: quickActionsToggle.checked });
  quickActionsSaving = false;
  quickActionsStatus.textContent = reply.status === "ok" ? "" : "Could not save the Quick Actions preference.";
  await refreshQuickActions();
});

document.querySelector("#exclusions-form").addEventListener("submit", async event => {
  event.preventDefault();
  setSettingsBusy(true);
  const reply = await send({ type: "save-exclusions", text: exclusionsInput.value });
  if (reply.status === "ok") {
    applyExclusions(reply.exclusions, true);
    settingsStatus.textContent = "Field exclusions saved.";
  } else {
    settingsStatus.textContent = reply.status === "invalid"
      ? "Enter up to 100 field names or IDs, with at most 100 characters each."
      : "Could not save field exclusions.";
  }
  setSettingsBusy(false);
});

clearButton.addEventListener("click", async () => {
  setSettingsBusy(true);
  aiPanel.clear();
  const reply = await withAISettingsLock(() => send({ type: "clear-data" })).catch(() => ({ status: "error" }));
  aiPanel.finishClear();
  if (reply.status === "ok") {
    applyExclusions([], true);
    aiPanel.invalidate();
    themeStatus.textContent = "";
    refreshTheme();
    resetSection();
    resetCalculator();
    referencePanel.reset();
    referenceImport.clear();
    verificationPanel.clearPage();
    fieldMappingPanel.clearPage();
    formPanel.clearPage();
    settingsStatus.textContent = "Stored data cleared.";
    await Promise.all([refreshPage(), referencePanel.refresh(), verificationPanel.refresh(), formPanel.refresh()]);
  } else {
    settingsStatus.textContent = "Could not clear all stored data. Try again.";
  }
  setSettingsBusy(false);
});

chrome.tabs.onActivated.addListener(info => {
  if (info.windowId !== windowId) return;
  activeTabId = info.tabId;
  referencePanel.clearCapture();
  referenceImport.clear();
  verificationPanel.clearPage();
  fieldMappingPanel.clearPage();
  formPanel.clearPage();
  refreshPage();
  referencePanel.refresh();
  verificationPanel.refresh();
  formPanel.refresh();
});
chrome.tabs.onReplaced.addListener((addedTabId, removedTabId) => {
  if (removedTabId !== activeTabId) return;
  activeTabId = addedTabId;
  referencePanel.clearCapture();
  referenceImport.clear();
  verificationPanel.clearPage();
  fieldMappingPanel.clearPage();
  formPanel.clearPage();
  refreshPage();
  referencePanel.refresh();
  verificationPanel.refresh();
  formPanel.refresh();
});
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (tab.windowId === windowId && tab.active && (change.status || change.url !== undefined)) refreshPage();
  if (tabId === activeTabId && (change.status === "loading" || change.url !== undefined)) {
    referencePanel.clearCapture();
    referenceImport.clear();
    referencePanel.refresh();
    verificationPanel.clearPage();
    fieldMappingPanel.clearPage();
    verificationPanel.refresh();
    formPanel.clearPage();
    formPanel.refresh();
  }
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session") {
    if (Object.hasOwn(changes, PAGE_PREFIX + activeTabId) || Object.hasOwn(changes, RECORD_PREFIX + activeTabId)
      || Object.hasOwn(changes, REFERENCES_KEY)) refreshPage();
    if (Object.hasOwn(changes, PANEL_SECTION_KEY) && changes[PANEL_SECTION_KEY].newValue === undefined) {
      resetSection();
    }
  }
  if (area === "local" && Object.hasOwn(changes, EXCLUSIONS_KEY)) {
    refreshExclusions(changes[EXCLUSIONS_KEY].newValue === undefined);
  }
  if (area === "local" && Object.hasOwn(changes, THEME_KEY)) refreshTheme();
  if (area === "local" && Object.hasOwn(changes, QUICK_ACTIONS_KEY)) refreshQuickActions();
});

setSettingsBusy(true);
refreshTheme();
const initialChoices = send({ type: "read-panel-choices" });
const [initialTab] = await chrome.tabs.query({ active: true, windowId });
activeTabId ??= initialTab?.id;
for (const button of navigation) {
  button.addEventListener("click", async () => {
    sectionChanged = true;
    const section = button.dataset.section;
    showSection(section);
    panelStatus.textContent = "";
    const reply = await send({ type: "save-panel-choice", key: PANEL_SECTION_KEY, value: section });
    if (reply.status !== "ok" && button.hasAttribute("aria-current")) {
      panelStatus.textContent = "Could not remember the selected feature.";
    }
  });
}

const restoreSection = initialChoices.then(reply => {
  if (!sectionChanged && reply.status === "ok") showSection(reply.section);
});
[resetCalculator] = await Promise.all([
  setupCalculator(send, initialChoices, () => ({ windowId, tabId: activeTabId })),
  refreshPage(), refreshExclusions(), refreshQuickActions(), referencePanel.refresh(),
  verificationPanel.refresh(), restoreSection
]);
connectButton.disabled = false;
setSettingsBusy(false);


import {
  PAGE_PREFIX, PROFILE_LIMIT, REFERENCE_FIELD_LIMIT, REFERENCES_KEY, SAVED_PROFILES_KEY,
  getReferenceState, getReferenceTemplates, referenceName, referenceText, saveReferenceProfiles, saveReferenceState
} from "../storage.js";
import { canonicalFieldFor, makeCustomKey, templateDefaults } from "./reference-schema.js";
import { setupReferenceTemplates } from "./reference-templates.js";

function nameInUse(items, name, id) {
  const normalized = name.toLowerCase();
  return items.some(item => item.id !== id && item.name.toLowerCase() === normalized);
}

async function templateFields(template) {
  if (typeof template !== "string" || template.length > 36) return null;
  const definitions = template === "blank" ? []
    : (await getReferenceTemplates()).find(item => item.id === template)?.fields
      ?? (template === "personal" ? templateDefaults(true) : null);
  return definitions?.filter(field => field.enabled).map(({ enabled, ...definition }) => ({
    ...structuredClone(definition), id: definition.key, value: ""
  })) ?? null;
}

export async function getReferenceImportTarget(target) {
  const state = await getReferenceState();
  if (typeof target?.profileId === "string" && target.templateId === undefined) {
    const profile = state.profiles.find(item => item.id === target.profileId);
    return profile ? { status: "ok", state, profile } : { status: "missing-profile" };
  }
  const name = referenceName(target?.name);
  if (target?.profileId !== undefined || !name) return { status: "invalid-name" };
  if (nameInUse(state.profiles, name)) return { status: "duplicate-name" };
  if (state.profiles.length >= PROFILE_LIMIT) return { status: "profile-limit" };
  const fields = await templateFields(target.templateId);
  if (!fields) return { status: "invalid-template" };
  if (!fields.length) return { status: "empty-template" };
  return { status: "ok", state, profile: { id: null, name, fields }, templateId: target.templateId };
}

export async function applyReferenceImport({ state, profile }, values, overwrite, recheck) {
  const updates = new Map(values.map(({ referenceId, value }) => [referenceId, value]));
  const changed = new Map();
  if (!updates.size || updates.size !== values.length) return { status: "invalid-selection" };
  for (const [id, value] of updates) {
    const field = profile.fields.find(item => item.id === id);
    if (!field || referenceText(value) !== value || typeof value !== "string" || !value.trim()) {
      return { status: "invalid-selection" };
    }
    if (field.value === value) continue;
    if (field.value && !overwrite) return { status: "confirm-overwrite" };
    changed.set(field.id, value);
  }
  if (!changed.size) return { status: "no-changes" };
  const isNew = profile.id === null;
  const updated = {
    ...profile, id: profile.id ?? crypto.randomUUID(), fields: profile.fields.map(field => ({
      ...field, id: isNew ? crypto.randomUUID() : field.id, value: changed.get(field.id) ?? field.value
    }))
  };
  const next = { ...state, activeId: isNew ? updated.id : state.activeId,
    profiles: isNew ? [...state.profiles, updated] : state.profiles.map(item => item.id === profile.id ? updated : item) };
  const invalidation = isNew ? {} : { profileId: profile.id, fieldIds: [...changed.keys()] };
  let status;
  const saved = await saveReferenceState(next, undefined, invalidation, async () => {
    status = await recheck();
    return status === "ok";
  });
  return saved ? { status: "ok", count: changed.size, name: profile.name } : { status };
}

export async function getReferenceCaptureTarget(profileId, fieldId) {
  if (typeof profileId !== "string" || typeof fieldId !== "string") return null;
  const { profiles, activeId } = await getReferenceState();
  if (profileId !== activeId) return null;
  const profile = profiles.find(item => item.id === profileId);
  const field = profile?.fields.find(item => item.id === fieldId);
  return field ? { profileId, fieldId, profileName: profile.name, fieldName: field.name, value: field.value } : null;
}

export async function getReferenceView() {
  const { profiles, activeId, saved } = await getReferenceState();
  const active = profiles.find(profile => profile.id === activeId) ?? null;
  const savedCopy = saved.find(profile => profile.id === activeId);
  const storageStatus = !active ? "empty" : !savedCopy ? "temporary"
    : JSON.stringify(active) === JSON.stringify(savedCopy) ? "saved" : "modified";
  return { profiles: profiles.map(({ id, name }) => ({ id, name })), active, storageStatus };
}

export async function updateReferences(message, capture, canSave) {
  const { action, profileId, fieldId } = message;
  const state = await getReferenceState();
  const previousActive = state.activeId;
  let invalidation;
  const profile = state.profiles.find(item => item.id === profileId);
  if (action !== "create" && !profile) return "missing-profile";

  switch (action) {
    case "create":
    case "rename": {
      const name = referenceName(message.name);
      if (!name) return "invalid-name";
      if (nameInUse(state.profiles, name, action === "rename" ? profile.id : undefined)) return "duplicate-name";
      if (action === "rename") {
        profile.name = name;
      } else {
        const template = message.template ?? "blank";
        if (state.profiles.length >= PROFILE_LIMIT) return "profile-limit";
        const fields = await templateFields(template);
        if (!fields) return "invalid-template";
        state.activeId = crypto.randomUUID();
        for (const field of fields) field.id = crypto.randomUUID();
        state.profiles.push({ id: state.activeId, name, fields });
      }
      break;
    }
    case "select":
      state.activeId = profile.id;
      break;
    case "delete": {
      const saved = state.saved.filter(item => item.id !== profile.id);
      state.profiles = state.profiles.filter(item => item.id !== profile.id);
      if (state.activeId === profile.id) state.activeId = state.profiles[0]?.id ?? null;
      if (saved.length === state.saved.length) break;

      await saveReferenceProfiles(saved);
      // Keep the persistent copy deleted even if the session write needs a retry.
      return saveReferenceState(state, undefined, previousActive !== state.activeId ? {} : undefined)
        .then(() => "ok", () => "delete-session-failed");
    }
    case "persist": {
      if (nameInUse(state.saved, profile.name, profile.id)) return "duplicate-saved-name";
      const index = state.saved.findIndex(item => item.id === profile.id);
      if (index === -1) state.saved.push(profile);
      else state.saved[index] = profile;
      await saveReferenceProfiles(state.saved);
      return "ok";
    }
    case "set-field": {
      const name = referenceName(message.name);
      const value = referenceText(capture ? capture.text : message.value);
      if (!name) return "invalid-name";
      if (value === null) return "invalid-value";
      if (nameInUse(profile.fields, name, fieldId)) return "duplicate-name";
      if (fieldId === null) {
        if (profile.fields.length >= REFERENCE_FIELD_LIMIT) return "field-limit";
        profile.fields.push({
          id: crypto.randomUUID(), name, value, key: makeCustomKey(name, profile.fields), aliases: [], description: ""
        });
      } else {
        const field = profile.fields.find(item => item.id === fieldId);
        if (!field) return "missing-field";
        if (field.name !== name || field.value !== value) invalidation = { profileId, fieldId };
        if (field.name !== name) {
          if (!field.key) {
            const definition = canonicalFieldFor(field, profile.fields);
            field.key = definition?.key ?? makeCustomKey(field.name, profile.fields);
            field.aliases = [...(definition?.aliases ?? [])];
            field.description = definition?.description ?? "";
          }
          field.legacyName ??= field.name;
        }
        Object.assign(field, { name, value });
      }
      break;
    }
    case "delete-field": {
      const fields = profile.fields.filter(item => item.id !== fieldId);
      if (fields.length === profile.fields.length) return "missing-field";
      profile.fields = fields;
      invalidation = { profileId, fieldId };
      break;
    }
    default:
      return "error";
  }
  const saved = await saveReferenceState(state, capture, previousActive !== state.activeId ? {} : invalidation, canSave);
  return saved ? "ok" : "cancelled";
}

const messages = {
  "invalid-template": "That template is no longer available. Choose another template.",
  "invalid-name": "Enter a name of 1 to 100 characters.",
  "invalid-value": "Enter a value of up to 1,500 characters.",
  "duplicate-name": "That name is already in use.",
  "duplicate-saved-name": "A saved profile already uses this name. Rename this profile before saving.",
  "missing-profile": "That profile is no longer available.",
  "missing-field": "That field is no longer available.",
  "missing-draft": "That selection is no longer available. Highlight it again on the page.",
  "delete-session-failed": "The saved copy was removed. Retry to remove this session’s copy.",
  "profile-limit": "The profile list is full.",
  "field-limit": "This profile has reached its field limit.",
  error: "Could not update references. Try again."
};

const storageLabels = {
  empty: "Create a profile to add reference fields.",
  temporary: "Temporary profile",
  saved: "Saved on this device",
  modified: "Unsaved changes"
};

export function setupReferences(send, context) {
  const controls = document.querySelector("#reference-controls");
  const select = document.querySelector("#reference-active");
  const profileForm = document.querySelector("#reference-profile");
  const profileName = document.querySelector("#reference-profile-name");
  const template = document.querySelector("#reference-template");
  const rename = document.querySelector("#reference-rename");
  const remove = document.querySelector("#reference-delete");
  const persist = document.querySelector("#reference-persist");
  const storageStatus = document.querySelector("#reference-storage");
  const fields = document.querySelector("#reference-fields");
  const fieldForm = document.querySelector("#reference-field");
  const fieldName = document.querySelector("#reference-field-name");
  const fieldValue = document.querySelector("#reference-value");
  const saveField = document.querySelector("#reference-save-field");
  const cancel = document.querySelector("#reference-cancel-field");
  const capturePanel = document.querySelector("#reference-capture");
  const captureText = document.querySelector("#reference-capture-text");
  const useCapture = document.querySelector("#reference-use-capture");
  const discard = document.querySelector("#reference-discard");
  const preview = document.querySelector("#reference-preview");
  const previewTarget = document.querySelector("#reference-preview-target");
  const previewExisting = document.querySelector("#reference-preview-existing");
  const previewCurrent = document.querySelector("#reference-preview-current");
  const candidates = document.querySelector("#reference-candidates");
  const previewValue = document.querySelector("#reference-preview-value");
  const apply = document.querySelector("#reference-apply");
  const cancelDirect = document.querySelector("#reference-cancel-capture");
  const status = document.querySelector("#reference-status");
  const resetTemplates = setupReferenceTemplates(send, template);
  let active = null;
  let draft = null;
  let chosenDraft = null;
  let fieldId = null;
  let request = 0;
  let busy = false;
  let direct;

  function setCaptureActive(button, fieldName, capturing) {
    button.toggleAttribute("data-capturing", capturing);
    button.textContent = capturing ? "Capturing…" : "Capture";
    button.setAttribute("aria-label", `${capturing ? "Capturing value for" : "Capture value for"} ${fieldName}`);
  }

  function closeDirectCapture(message, restoreFocus = false) {
    const trigger = direct?.trigger;
    const focused = document.activeElement;
    const returnFocus = restoreFocus && !preview.hidden
      && (focused === document.body || preview.contains(focused));
    const port = direct?.port;
    if (trigger) setCaptureActive(trigger, direct.field.name, false);
    direct = undefined;
    port?.disconnect();
    preview.hidden = true;
    cancelDirect.disabled = false;
    candidates.replaceChildren();
    previewTarget.textContent = previewCurrent.textContent = previewValue.textContent = "";
    if (message) status.textContent = message;
    if (returnFocus) (trigger?.isConnected ? trigger : select).focus();
  }

  function renderCandidate() {
    const choice = candidates.value === "" ? undefined : direct?.values?.[Number(candidates.value)];
    previewValue.textContent = choice ?? "";
    apply.disabled = choice === undefined;
  }

  function startDirectCapture(field, trigger) {
    if (busy || !active || direct?.applying) return;
    closeDirectCapture();
    try {
      const port = chrome.runtime.connect({ name: "form-helper-selection" });
      const operation = { port, profileId: active.id, profileName: active.name, field, trigger };
      direct = operation;
      setCaptureActive(trigger, field.name, true);
      status.textContent = `Select a value for ${operation.profileName} · ${field.name}. Press Escape to cancel.`;
      port.onMessage.addListener(reply => {
        if (direct !== operation) return;
        if (reply.status === "preview") {
          operation.values = reply.values;
          previewTarget.textContent = `${reply.target.profileName} · ${reply.target.fieldName}`;
          previewExisting.hidden = reply.target.value === "";
          previewCurrent.textContent = reply.target.value;
          apply.textContent = previewExisting.hidden ? "Use value" : "Replace value";
          const options = reply.values.map((text, index) => {
            const option = document.createElement("option");
            option.value = String(index);
            const excerpt = text.length > 80 ? text.slice(0, 80) + "…" : text;
            option.textContent = reply.values.length > 1 ? `${index + 1}. ${excerpt}` : excerpt;
            return option;
          });
          if (options.length > 1) {
            const placeholder = document.createElement("option");
            placeholder.value = "";
            placeholder.textContent = "Choose a captured value";
            options.unshift(placeholder);
          }
          candidates.replaceChildren(...options);
          candidates.value = options[0].value;
          candidates.disabled = false;
          renderCandidate();
          preview.hidden = false;
          status.textContent = reply.limited ? "Selection limit reached. Review the available values." : "";
          (options.length > 1 ? candidates : apply).focus();
          return;
        }
        const messages = {
          applied: "Reference value updated.",
          busy: "Finish the current page selection first.",
          unavailable: "Could not capture this value. Check the page connection and try again.",
          cancelled: "Capture cancelled. Check the active profile and field before trying again.",
          empty: "No eligible value found. Try another selection."
        };
        closeDirectCapture(messages[reply.status] ?? "Could not update the reference value.", true);
      });
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        if (direct === operation) closeDirectCapture("Capture ended. Try again.", true);
      });
      port.postMessage({ type: "start", feature: "references", profileId: active.id, fieldId: field.id, ...context() });
    } catch {
      closeDirectCapture("Could not start capture. Try again.");
    }
  }

  candidates.addEventListener("change", renderCandidate);
  apply.addEventListener("click", () => {
    if (!direct?.values || apply.disabled || direct.applying) return;
    direct.applying = true;
    candidates.disabled = apply.disabled = cancelDirect.disabled = true;
    try {
      direct.port.postMessage({ type: "apply", index: Number(candidates.value), confirmed: !previewExisting.hidden });
    } catch {
      closeDirectCapture("Could not apply the captured value. Try again.", true);
    }
  });
  cancelDirect.addEventListener("click", () => {
    if (!direct?.applying) closeDirectCapture("Capture cancelled.", true);
  });
  controls.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !direct || direct.applying) return;
    event.preventDefault();
    closeDirectCapture("Capture cancelled.", true);
  });

  function resetField() {
    fieldId = null;
    fieldName.value = "";
    fieldValue.value = "";
    fieldValue.readOnly = false;
    chosenDraft = null;
    saveField.textContent = "Add field";
    cancel.hidden = true;
    useCapture.disabled = !active || !draft;
  }

  function clearCapture() {
    closeDirectCapture(direct ? "Capture cancelled." : "");
    request++;
    draft = null;
    if (chosenDraft) resetField();
    captureText.textContent = "";
    capturePanel.hidden = true;
    useCapture.disabled = true;
  }

  function reset() {
    profileName.value = "";
    resetField();
    clearCapture();
    resetTemplates();
  }

  async function refresh() {
    const latest = ++request;
    const reply = await send({ type: "references-read", ...context() });
    if (request !== latest) return;
    if (reply.status !== "ok") {
      reset();
      active = null;
      select.replaceChildren();
      select.disabled = rename.disabled = remove.disabled = persist.disabled = true;
      fields.replaceChildren();
      fieldForm.hidden = true;
      storageStatus.textContent = "";
      status.textContent = "Could not load reference profiles.";
      return;
    }

    if (active?.id !== reply.active?.id) {
      resetField();
      profileName.value = "";
    }
    if (direct && !direct.applying) {
      const field = reply.active?.fields.find(item => item.id === direct.field.id);
      if (reply.active?.id !== direct.profileId || reply.active.name !== direct.profileName
        || field?.name !== direct.field.name || field?.value !== direct.field.value) {
        closeDirectCapture("Capture cancelled because the profile or field changed.");
      }
    }
    active = reply.active;
    draft = reply.draft;
    if ((fieldId && !active?.fields.some(item => item.id === fieldId))
      || (chosenDraft && draft?.id !== chosenDraft)) resetField();
    const options = reply.profiles.map(profile => {
      const option = document.createElement("option");
      option.value = profile.id;
      option.textContent = profile.name;
      return option;
    });
    if (!options.length) {
      const empty = document.createElement("option");
      empty.textContent = "No profiles yet";
      options.push(empty);
    }
    select.replaceChildren(...options);
    if (active) select.value = active.id;
    select.disabled = rename.disabled = remove.disabled = persist.disabled = !active;
    storageStatus.textContent = storageLabels[reply.storageStatus];
    fieldForm.hidden = !active;
    capturePanel.hidden = !draft;
    captureText.textContent = draft?.text ?? "";
    useCapture.disabled = !active || !draft || chosenDraft === draft.id;
    fields.replaceChildren(...(active?.fields ?? []).map(field => {
      const row = document.createElement("li");
      row.dataset.id = field.id;
      const name = document.createElement("strong");
      name.textContent = field.name;
      const value = document.createElement("span");
      value.textContent = field.value || "(empty)";
      const capture = document.createElement("button");
      capture.type = "button";
      capture.dataset.action = "capture";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.textContent = "Edit";
      edit.dataset.action = "edit";
      edit.setAttribute("aria-label", `Edit ${field.name}`);
      const removeField = document.createElement("button");
      removeField.type = "button";
      removeField.textContent = "Remove";
      removeField.dataset.action = "delete-field";
      removeField.setAttribute("aria-label", `Remove ${field.name}`);
      row.append(name, value, capture, edit, removeField);
      const capturing = direct?.profileId === active.id && direct.field.id === field.id;
      setCaptureActive(capture, field.name, capturing);
      if (capturing) direct.trigger = capture;
      return row;
    }));
  }

  async function update(action, values = {}) {
    if (busy) return false;
    busy = controls.disabled = true;
    const reply = await send({ type: "references-update", ...context(), action, profileId: active?.id, ...values });
    busy = controls.disabled = false;
    status.textContent = reply.status === "ok" ? "" : (messages[reply.status] ?? messages.error);
    if (reply.status !== "ok") refresh();
    return reply.status === "ok";
  }

  select.addEventListener("change", () => update("select", { profileId: select.value }));
  profileForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (await update(event.submitter === rename ? "rename" : "create", { name: profileName.value, template: template.value })) profileName.value = "";
  });
  remove.addEventListener("click", () => update("delete"));
  persist.addEventListener("click", () => update("persist"));
  fieldForm.addEventListener("submit", async event => {
    event.preventDefault();
    const value = chosenDraft ? { draftId: chosenDraft } : { value: fieldValue.value };
    if (await update("set-field", { fieldId, name: fieldName.value, ...value })) resetField();
  });
  cancel.addEventListener("click", resetField);
  useCapture.addEventListener("click", () => {
    if (!draft || !active) return;
    chosenDraft = draft.id;
    fieldValue.value = draft.text;
    fieldValue.readOnly = true;
    cancel.hidden = false;
    useCapture.disabled = true;
    fieldName.focus();
  });
  discard.addEventListener("click", () => {
    if (draft) update("discard", { draftId: draft.id });
  });
  fields.addEventListener("click", event => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const id = button.parentElement.dataset.id;
    if (button.dataset.action === "delete-field") {
      update("delete-field", { fieldId: id });
      return;
    }
    const field = active?.fields.find(item => item.id === id);
    if (!field) return;
    if (button.dataset.action === "capture") {
      startDirectCapture(field, button);
      return;
    }
    resetField();
    fieldId = field.id;
    fieldName.value = field.name;
    fieldValue.value = field.value;
    saveField.textContent = "Update field";
    cancel.hidden = false;
    fieldName.focus();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    const pageChange = changes[PAGE_PREFIX + context().tabId];
    const draftChanged = pageChange?.oldValue?.referenceDraft?.id !== pageChange?.newValue?.referenceDraft?.id;
    if ((area === "session" && (Object.hasOwn(changes, REFERENCES_KEY)
      || draftChanged))
      || (area === "local" && Object.hasOwn(changes, SAVED_PROFILES_KEY))) refresh();
  });
  return { clearCapture, refresh, reset };
}

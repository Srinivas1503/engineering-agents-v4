import {
  PAGE_PREFIX, PROFILE_LIMIT, REFERENCE_FIELD_LIMIT, REFERENCES_KEY, SAVED_PROFILES_KEY,
  getReferenceState, referenceName, referenceText, saveReferenceProfiles, saveReferenceState
} from "../storage.js";

function nameInUse(items, name, id) {
  const normalized = name.toLowerCase();
  return items.some(item => item.id !== id && item.name.toLowerCase() === normalized);
}

export async function getReferenceView() {
  const { profiles, activeId, saved } = await getReferenceState();
  const active = profiles.find(profile => profile.id === activeId) ?? null;
  const savedCopy = saved.find(profile => profile.id === activeId);
  const storageStatus = !active ? "empty" : !savedCopy ? "temporary"
    : JSON.stringify(active) === JSON.stringify(savedCopy) ? "saved" : "modified";
  return { profiles: profiles.map(({ id, name }) => ({ id, name })), active, storageStatus };
}

export async function updateReferences(message, capture) {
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
        if (state.profiles.length >= PROFILE_LIMIT) return "profile-limit";
        state.activeId = crypto.randomUUID();
        state.profiles.push({ id: state.activeId, name, fields: [] });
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
        profile.fields.push({ id: crypto.randomUUID(), name, value });
      } else {
        const field = profile.fields.find(item => item.id === fieldId);
        if (!field) return "missing-field";
        if (field.name !== name || field.value !== value) invalidation = { profileId, fieldId };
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
  await saveReferenceState(state, capture, previousActive !== state.activeId ? {} : invalidation);
  return "ok";
}

const messages = {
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
  const status = document.querySelector("#reference-status");
  let active = null;
  let draft = null;
  let chosenDraft = null;
  let fieldId = null;
  let request = 0;
  let busy = false;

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
      row.append(name, value, edit, removeField);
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
    if (await update(event.submitter === rename ? "rename" : "create", { name: profileName.value })) profileName.value = "";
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

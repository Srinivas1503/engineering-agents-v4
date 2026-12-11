import {
  EXCLUSIONS_KEY, PAGE_PREFIX, REFERENCES_KEY, SAVED_MAPPING_LIMIT,
  getReferenceState, getSavedMappings, isFormId, saveMappings, setPage, validFormSnapshot
} from "../storage.js";
import { fieldKey } from "./verification.js";
import { displayValue, listForms } from "./form-differences.js";

const aliases = new Map([
  ["name", "full name"], ["customer name", "full name"], ["applicant name", "full name"],
  ["given name", "first name"], ["additional name", "middle name"],
  ["surname", "last name"], ["family name", "last name"],
  ["mobile", "phone number"], ["mobile number", "phone number"], ["contact number", "phone number"],
  ["telephone", "phone number"], ["tel", "phone number"], ["phone", "phone number"],
  ["postal code", "zip code"], ["pin code", "zip code"], ["pin zip code", "zip code"], ["postcode", "zip code"],
  ["province", "state"], ["address level1", "state"], ["address level2", "city"],
  ["email", "email address"], ["dob", "date of birth"], ["bday", "date of birth"], ["country name", "country"]
]);
const autocompleteTokens = new Set([
  "name", "given-name", "additional-name", "family-name", "tel", "email", "bday",
  "address-line1", "address-line2", "address-level1", "address-level2", "postal-code", "country", "country-name"
]);

function mappingKey(text) {
  const key = fieldKey(text).replace(/[^\p{L}\p{N}]+/gu, " ").trim()
    .replace(/^(address line)([12])$/, "$1 $2");
  return aliases.get(key) ?? key;
}

export function suggestMappings(fields, references) {
  const referenceKeys = references.map(reference => mappingKey(reference.name));
  const counts = new Map();
  const candidates = fields.map(({ kind, mapping }) => {
    if (!mapping.hints) return [];
    const keys = new Set(mapping.hints.map(mappingKey).filter(Boolean));
    for (const token of mapping.autocomplete) {
      if (autocompleteTokens.has(token)) keys.add(mappingKey(token));
    }
    if (kind === "tel" || kind === "email") keys.add(mappingKey(kind));
    const matches = references.filter((_, index) => keys.has(referenceKeys[index]));
    for (const { id } of matches) counts.set(id, (counts.get(id) ?? 0) + 1);
    return matches;
  });
  return candidates.map(matches => {
    if (!references.length) return { status: "unmapped", reason: "No reference fields are available." };
    if (!matches.length) return { status: "unmapped", reason: "No reference label matches." };
    if (matches.length > 1 || counts.get(matches[0].id) > 1) {
      return { status: "ambiguous", reason: "More than one field could match. Choose the intended reference." };
    }
    const [reference] = matches;
    if (!reference.value.trim()) return { status: "unmapped", reason: "The corresponding reference value is empty." };
    return { status: "suggested", referenceId: reference.id };
  });
}

function validMappingFields(snapshot) {
  if (!validFormSnapshot(snapshot)) return false;
  const strings = (items, count, length) => Array.isArray(items) && items.length <= count
    && items.every(item => typeof item === "string" && item.length <= length);
  return snapshot.fields.every(({ mapping }) => isFormId(mapping?.id)
    && strings([mapping.name, mapping.htmlId], 2, 100)
    && (mapping.locator == null || (typeof mapping.locator === "string" && mapping.locator.length <= 4000))
    && (mapping.hints === null || strings(mapping.hints, 10, 120)) && strings(mapping.autocomplete, 8, 100))
    && new Set(snapshot.fields.map(({ mapping }) => mapping.id)).size === snapshot.fields.length;
}

async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function indexMappings(fields, keyFor) {
  const index = new Map();
  const keys = new Map();
  await Promise.all(fields.map(async field => {
    const key = keyFor(field);
    if (!key) return;
    const hash = await digest(key);
    if (!index.has(hash)) index.set(hash, []);
    index.get(hash).push(field);
    keys.set(field, hash);
  }));
  return { index, keys };
}

export async function handleFieldMapping(page, message, sendPage, getExclusions) {
  if (!page) return { status: "disconnected" };
  if (message.action === "forms") {
    const forms = await listForms(sendPage);
    return forms ? { status: "ok", documentId: page.documentId, forms } : { status: "unavailable" };
  }
  const { action, tabId, documentId, formId, profileId, fieldId, referenceId, referenceName } = message;
  if (page.documentId !== documentId || !isFormId(formId)
    || !["detect", "confirm", "reject", "save", "reuse", "delete"].includes(action)) {
    return { status: "unavailable" };
  }
  const { profiles, activeId } = await getReferenceState();
  const profile = profiles.find(item => item.id === activeId);
  const review = action === "confirm" || action === "reject";
  if (((review || action === "save" || action === "reuse") && (!profile || profile.id !== profileId))
    || (review && !isFormId(fieldId))) {
    return { status: "target-changed" };
  }
  const exclusions = await getExclusions();
  const reply = await sendPage({ type: "detect-fields", formId, exclusions });
  if (reply?.status === "form-unavailable") {
    if (page.fieldMapping?.formId === formId) {
      const { fieldMapping, ...current } = page;
      await setPage(tabId, current);
    }
    return { status: "form-unavailable" };
  }
  const snapshot = reply?.snapshot;
  if (reply?.status !== "ok" || !validMappingFields(snapshot)) return { status: "unavailable" };
  const contextKey = typeof reply.templateContext === "string" && reply.templateContext.length <= 4000
    ? await digest(reply.templateContext) : null;
  const saved = contextKey ? await getSavedMappings() : [];
  const templateIndex = saved.findIndex(item => item.key === contextKey);
  let template = saved[templateIndex];

  const previous = page.fieldMapping;
  const references = profile?.fields ?? [];
  const referenceById = new Map(references.map(item => [item.id, item]));
  const ids = new Set(snapshot.fields.map(({ mapping }) => mapping.id));
  const decisions = new Map();
  if (previous?.formId === formId && previous.profileId === profile?.id) {
    for (const decision of previous.decisions) {
      const reference = referenceById.get(decision.referenceId);
      if (ids.has(decision.fieldId) && (decision.referenceId === null
        || (reference?.name === decision.referenceName && reference.value.trim()))) decisions.set(decision.fieldId, decision);
    }
  }
  if (review) {
    if (!ids.has(fieldId)) return { status: "target-changed" };
    const reference = referenceById.get(referenceId);
    if (action === "confirm" && (!reference?.value.trim() || reference.name !== referenceName)) {
      return { status: "target-changed" };
    }
    decisions.set(fieldId, action === "confirm"
      ? { fieldId, referenceId, referenceName: reference.name } : { fieldId, referenceId: null });
  }
  const unresolved = [];
  if (action === "delete" || action === "reuse" || action === "save") {
    if (!contextKey) return { status: "unnamed-form" };
    if (message.templateKey !== contextKey) return { status: "target-changed" };
    if (action !== "save" && !template) return { status: "no-saved-mappings" };
  }
  if (action === "delete") {
    saved.splice(templateIndex, 1);
    await saveMappings(saved);
    template = undefined;
  } else if (action === "save" || template) {
    const webpage = await indexMappings(snapshot.fields, field => field.mapping.locator);
    const logical = await indexMappings(references, reference => mappingKey(reference.name));
    if (action === "save") {
      const fields = [];
      for (const decision of decisions.values()) {
        if (decision.referenceId === null) continue;
        const field = snapshot.fields.find(item => item.mapping.id === decision.fieldId);
        const reference = referenceById.get(decision.referenceId);
        const fieldKey = webpage.keys.get(field);
        const referenceKey = logical.keys.get(reference);
        if (webpage.index.get(fieldKey)?.length !== 1 || logical.index.get(referenceKey)?.length !== 1) {
          return { status: "ambiguous-save" };
        }
        fields.push({ fieldKey, referenceKey });
      }
      if (!fields.length) return { status: "no-confirmations" };
      if (templateIndex < 0 && saved.length >= SAVED_MAPPING_LIMIT) return { status: "saved-limit" };
      template = { key: contextKey, fields };
      if (templateIndex < 0) saved.push(template);
      else saved[templateIndex] = template;
      await saveMappings(saved);
    } else {
      if (action === "reuse") decisions.clear();
      for (const [index, association] of template.fields.entries()) {
        const fields = webpage.index.get(association.fieldKey) ?? [];
        const referenceFields = logical.index.get(association.referenceKey) ?? [];
        const [field] = fields;
        const [reference] = referenceFields;
        let reason = "";
        if (fields.length === 0) reason = "Webpage field is missing or excluded.";
        else if (fields.length > 1) reason = "Webpage field is ambiguous.";
        else if (referenceFields.length > 1) reason = "Reference field is ambiguous.";
        else if (!reference?.value.trim()) reason = "Reference field is missing or empty.";
        if (reason) unresolved.push({ label: fields.length === 1 ? field.label : "Saved association " + (index + 1), reason });
        else if (action === "reuse") decisions.set(field.mapping.id, { fieldId: field.mapping.id,
          referenceId: reference.id, referenceName: reference.name });
      }
    }
  }
  if (decisions.size) {
    const fieldMapping = { formId, profileId: profile.id, decisions: [...decisions.values()] };
    if (JSON.stringify(previous) !== JSON.stringify(fieldMapping)) await setPage(tabId, { ...page, fieldMapping });
  } else if (previous) {
    const { fieldMapping, ...current } = page;
    await setPage(tabId, current);
  }
  const suggestions = suggestMappings(snapshot.fields, references);
  const fields = snapshot.fields.map(({ label, value, mapping }, index) => {
    const decision = decisions.get(mapping.id);
    return { id: mapping.id, label, value, name: mapping.name, htmlId: mapping.htmlId,
      ...(decision ? { status: decision.referenceId === null ? "rejected" : "confirmed", referenceId: decision.referenceId }
        : suggestions[index]) };
  });
  return { status: "ok", documentId, formId, profileId: profile?.id ?? null,
    references: references.map(({ id, name, value }) => ({ id, name, empty: !value.trim() })),
    fields, skipped: snapshot.skipped, hasSaved: Boolean(template), unresolved, templateKey: contextKey,
    canSaveContext: Boolean(contextKey),
    canSave: Boolean(contextKey && [...decisions.values()].some(item => item.referenceId !== null)) };
}

export function setupFieldMapping(send, context) {
  const controls = document.querySelector("#mapping-controls");
  const find = document.querySelector("#mapping-find");
  const form = document.querySelector("#mapping-form");
  const refresh = document.querySelector("#mapping-refresh");
  const status = document.querySelector("#mapping-status");
  const results = document.querySelector("#mapping-fields");
  const actions = document.querySelector("#mapping-actions");
  const referencePicker = document.querySelector("#mapping-reference");
  const pick = document.querySelector("#mapping-pick");
  const confirmPicked = document.querySelector("#mapping-confirm-picked");
  const pickedText = document.querySelector("#mapping-picked");
  const save = document.querySelector("#mapping-save");
  const reuse = document.querySelector("#mapping-use-saved");
  const removeSaved = document.querySelector("#mapping-delete-saved");
  const unresolved = document.querySelector("#mapping-unresolved");
  let documentId;
  let revision = 0;
  let view;
  let port;
  let picked;

  function option(value, label) {
    const item = document.createElement("option");
    item.value = value;
    item.textContent = label;
    return item;
  }

  function clearPage() {
    revision++;
    clearPick();
    actions.hidden = true;
    view = undefined;
    documentId = undefined;
    controls.disabled = false;
    form.replaceChildren(option("", "Choose a form"));
    form.disabled = refresh.disabled = true;
    results.replaceChildren();
    status.textContent = "";
  }

  function clearPick() {
    const current = port;
    port = undefined;
    current?.disconnect();
    picked = undefined;
    pickedText.textContent = "";
    confirmPicked.hidden = true;
    pick.textContent = "Select webpage field";
    pick.disabled = !referencePicker.value;
  }

  async function request(action, data) {
    const current = ++revision;
    controls.disabled = true;
    const reply = await send({ type: "verification-mapping", ...context(), action, ...data });
    if (current !== revision) return null;
    controls.disabled = false;
    if (reply.status === "ok") return reply;
    if (!["unnamed-form", "ambiguous-save", "no-confirmations", "no-saved-mappings", "saved-limit"].includes(reply.status)) {
      results.replaceChildren();
      actions.hidden = true;
      view = undefined;
    }
    status.textContent = {
      disconnected: "Connect to the page before finding forms.",
      "form-unavailable": "The form changed. Choose Find forms again.",
      "target-changed": "The field or reference changed. Refresh fields and review the mapping again.",
      "unnamed-form": "This form has no unique identifier for saved mappings.",
      "ambiguous-save": "A confirmed field has no unique saved identifier. Review the mappings before saving.",
      "no-confirmations": "Confirm at least one mapping before saving.",
      "no-saved-mappings": "No saved mappings are available for this form.",
      "saved-limit": "Saved mapping limit reached. Delete a saved mapping before saving another."
    }[reply.status] ?? "Could not detect form fields. Try again.";
    return null;
  }

  function renderField(field, view) {
    const row = document.createElement("li");
    const label = document.createElement("strong");
    label.textContent = field.label;
    const identifiers = document.createElement("p");
    identifiers.textContent = [field.name && ("Name " + field.name), field.htmlId && ("ID " + field.htmlId)].filter(Boolean).join(" · ");
    const value = document.createElement("p");
    value.className = "mapping-value";
    value.textContent = displayValue(field.value);
    const state = document.createElement("p");
    state.textContent = {
      suggested: "Suggested", confirmed: "Confirmed mapping", ambiguous: "Ambiguous", rejected: "Rejected", unmapped: "Unmapped"
    }[field.status] + (field.reason ? ". " + field.reason : "");
    const picker = document.createElement("select");
    const fieldName = [field.label, field.name || field.htmlId].filter(Boolean).join(", ");
    picker.setAttribute("aria-label", "Reference field for " + fieldName);
    picker.append(option("", "Choose a reference field"), ...view.references.map(reference => {
      const item = option(reference.id, reference.name + (reference.empty ? " (empty)" : ""));
      item.disabled = reference.empty;
      return item;
    }));
    picker.value = field.referenceId ?? "";
    picker.disabled = !view.references.some(reference => !reference.empty);
    const confirm = document.createElement("button");
    confirm.type = "button";
    confirm.textContent = "Confirm mapping";
    confirm.setAttribute("aria-label", "Confirm mapping for " + fieldName);
    confirm.disabled = !picker.value || field.status === "confirmed";
    picker.addEventListener("change", () => {
      confirm.disabled = !picker.value || (field.status === "confirmed" && picker.value === field.referenceId);
    });
    confirm.addEventListener("click", () => detect("confirm", field.id, picker.value, view.profileId,
      view.references.find(reference => reference.id === picker.value)?.name));
    row.append(label, identifiers, value, state, picker, confirm);
    if (field.status === "suggested" || field.status === "confirmed") {
      const reject = document.createElement("button");
      reject.type = "button";
      reject.textContent = field.status === "suggested" ? "Reject suggestion" : "Remove mapping";
      reject.setAttribute("aria-label", reject.textContent + " for " + fieldName);
      reject.addEventListener("click", () => detect("reject", field.id, null, view.profileId));
      row.append(reject);
    }
    return row;
  }

  async function detect(action = "detect", fieldId, referenceId, profileId, referenceName) {
    if (!form.value || !documentId) return;
    clearPick();
    const reply = await request(action, { documentId, formId: form.value, fieldId, referenceId, profileId, referenceName,
      templateKey: view?.templateKey });
    if (!reply) return;
    view = reply;
    status.textContent = reply.fields.length === 1 ? "1 eligible field detected." : reply.fields.length + " eligible fields detected.";
    if (!reply.profileId) status.textContent += " Choose a reference profile before mapping.";
    if (reply.skipped) status.textContent += " Some fields were unavailable or exceeded the capture limits.";
    if (reply.canSaveContext === false) status.textContent += " This form has no unique saved-mapping identifier.";
    if (action === "save") status.textContent += " Confirmed mappings saved for this form.";
    if (action === "reuse") status.textContent += " Saved mappings reviewed against this form and profile.";
    if (action === "delete") status.textContent += " Saved mappings deleted.";
    const previousReference = referencePicker.value;
    const available = reply.references.filter(reference => !reference.empty);
    referencePicker.replaceChildren(option("", "Choose a reference field"), ...available.map(reference => option(reference.id, reference.name)));
    referencePicker.value = available.some(reference => reference.id === previousReference) ? previousReference : "";
    referencePicker.disabled = !available.length;
    pick.disabled = !referencePicker.value;
    save.disabled = !reply.canSave;
    reuse.disabled = !reply.hasSaved || !reply.profileId;
    removeSaved.disabled = !reply.hasSaved;
    unresolved.replaceChildren(...(reply.unresolved ?? []).map(issue => {
      const row = document.createElement("li");
      row.textContent = issue.label + ": Unresolved. " + issue.reason;
      return row;
    }));
    unresolved.hidden = !reply.unresolved?.length;
    actions.hidden = false;
    results.replaceChildren(...reply.fields.map(field => renderField(field, reply)));
  }

  referencePicker.addEventListener("change", clearPick);
  pick.addEventListener("click", () => {
    if (port) {
      clearPick();
      status.textContent = "Field selection cancelled.";
      return;
    }
    const reference = view?.references.find(item => item.id === referencePicker.value && !item.empty);
    if (!reference) return;
    const profileId = view.profileId;
    clearPick();
    try {
      const connection = chrome.runtime.connect({ name: "form-helper-selection" });
      port = connection;
      pick.textContent = "Cancel field selection";
      status.textContent = "Click a field or drag around one field in the selected form. Press Escape to cancel.";
      connection.onMessage.addListener(reply => {
        if (port !== connection) return;
        clearPick();
        if (reply.status === "selected-field") {
          picked = { fieldId: reply.fieldId, reference, profileId };
          pickedText.textContent = reply.label + " → " + reference.name;
          confirmPicked.hidden = false;
          confirmPicked.focus();
          status.textContent = "Review the selected mapping before confirming.";
        } else status.textContent = {
          empty: "No eligible control from the selected form was captured.",
          ambiguous: "More than one field was selected. Select a single control.",
          cancelled: "Field selection cancelled.",
          busy: "Finish the active page selection first."
        }[reply.status] ?? "Could not select a webpage control.";
      });
      connection.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        if (port === connection) {
          clearPick();
          status.textContent = "Field selection ended. Try again.";
        }
      });
      connection.postMessage({ type: "start", feature: "mapping", ...context(),
        documentId, formId: form.value, fieldId: reference.id, profileId });
    } catch {
      clearPick();
      status.textContent = "Could not start field selection.";
    }
  });
  confirmPicked.addEventListener("click", () => {
    if (picked) detect("confirm", picked.fieldId, picked.reference.id, picked.profileId, picked.reference.name);
  });
  controls.addEventListener("keydown", event => {
    if (event.key === "Escape" && (port || picked)) {
      event.preventDefault();
      clearPick();
      status.textContent = "Field selection cancelled.";
    }
  });
  save.addEventListener("click", () => detect("save", undefined, undefined, view?.profileId));
  reuse.addEventListener("click", () => detect("reuse", undefined, undefined, view?.profileId));
  removeSaved.addEventListener("click", () => detect("delete"));

  find.addEventListener("click", async () => {
    const previousForm = form.value;
    const previousDocument = documentId;
    clearPage();
    const reply = await request("forms");
    if (!reply) return;
    documentId = reply.documentId;
    form.append(...reply.forms.map(item => option(item.id, item.label)));
    form.disabled = !reply.forms.length;
    if (reply.forms.length === 1) form.value = reply.forms[0].id;
    else if (previousDocument === documentId && reply.forms.some(item => item.id === previousForm)) form.value = previousForm;
    refresh.disabled = !form.value;
    if (form.value) await detect();
    else status.textContent = reply.forms.length ? "Choose a form to detect fields." : "No standard HTML forms found.";
  });
  form.addEventListener("change", () => {
    clearPick();
    actions.hidden = true;
    view = undefined;
    results.replaceChildren();
    refresh.disabled = !form.value;
    status.textContent = form.value ? "" : "Choose a form to detect fields.";
    detect();
  });
  refresh.addEventListener("click", () => detect());
  chrome.storage.onChanged.addListener((changes, area) => {
    if (!documentId) return;
    const page = changes[PAGE_PREFIX + context().tabId];
    if (area === "session" && page && page.newValue?.documentId !== documentId) {
      clearPage();
    } else if ((area === "session" && Object.hasOwn(changes, REFERENCES_KEY))
      || (area === "local" && Object.hasOwn(changes, EXCLUSIONS_KEY))) {
      revision++;
      clearPick();
      actions.hidden = true;
      view = undefined;
      controls.disabled = false;
      results.replaceChildren();
      status.textContent = "Reference or privacy settings changed. Refresh fields.";
    }
  });
  return { clearPage };
}

import {
  EXCLUSIONS_KEY, PAGE_PREFIX, RECORD_PREFIX, REFERENCES_KEY, SAVED_MAPPING_LIMIT,
  getReferenceState, getReferenceTemplates, getSavedMappings, isFormId, referenceText, saveMappings, setPage, validFormSnapshot
} from "../storage.js";
import { compareReference, fieldKey, statusLabels, verificationExplanation } from "./verification.js";
import { displayValue, listForms } from "./form-differences.js";
import { CANONICAL_FIELDS, builtInField, canonicalFieldFor } from "./reference-schema.js";

// Keep this table and mappingKey stable for saved v1.3.0 target hashes.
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
function suggestionKey(text) {
  return fieldKey(text).replace(/[^\p{L}\p{N}]+/gu, " ").trim()
    .replace(/^(address line)([12])$/, "$1 $2");
}

function mappingKey(text) {
  const key = suggestionKey(text);
  return aliases.get(key) ?? key;
}

const semanticFields = new Map(CANONICAL_FIELDS.flatMap(field =>
  [field.name, ...field.aliases].map(term => [mappingKey(term), field.key])));

function canonicalIdentity(reference, references, profileId) {
  const builtIn = canonicalFieldFor(reference, references);
  if (builtIn) return "built-in:" + builtIn.key;
  if (reference.origin) return "template-field:" + reference.origin;
  return reference.key ? "profile-field:" + JSON.stringify([profileId, reference.id]) : null;
}

// Explicit built-in fields keep their original meaning even if a template
// gives them another built-in field's display label.
const legacyIdentity = reference => mappingKey(builtInField(reference.key)?.name ?? reference.legacyName ?? reference.name);

export function suggestMappings(fields, references, importing = false) {
  const referenceKeys = references.map(reference => {
    const definition = canonicalFieldFor(reference, references);
    const terms = [reference.name, ...(reference.aliases ?? definition?.aliases ?? []), definition?.name ?? ""];
    return {
      explicit: terms.map(suggestionKey).filter(Boolean),
      legacy: definition && reference.key ? "" : mappingKey(reference.name)
    };
  });
  const counts = new Map();
  const candidates = fields.map(({ mapping }) => {
    if (!mapping.hints) return { matches: [], conflicting: false };
    const terms = [...mapping.hints, ...mapping.autocomplete.filter(token => autocompleteTokens.has(token))];
    const keys = new Set(terms.map(suggestionKey).filter(Boolean));
    const legacy = new Set(terms.map(mappingKey).filter(Boolean));
    const matches = references.filter((_, index) =>
      referenceKeys[index].explicit.some(key => keys.has(key)) || legacy.has(referenceKeys[index].legacy));
    for (const { id } of matches) counts.set(id, (counts.get(id) ?? 0) + 1);
    const semanticKeys = new Set([...legacy].map(key => semanticFields.get(key)).filter(Boolean));
    return { matches, conflicting: semanticKeys.size > 1 };
  });
  return candidates.map(({ matches, conflicting }) => {
    if (!references.length) return { status: "unmapped", reason: "No reference fields are available." };
    if (conflicting) return { status: "ambiguous", reason: "The webpage labels or attributes describe different fields." };
    if (!matches.length) return { status: "unmapped", reason: "No reference label matches." };
    if (matches.length > 1 || (!importing && counts.get(matches[0].id) > 1)) {
      return { status: "ambiguous", reason: "More than one field could match. Choose the intended reference." };
    }
    const [reference] = matches;
    if (!importing && !reference.value.trim()) return { status: "unmapped", reason: "The corresponding reference value is empty." };
    return { status: "suggested", referenceId: reference.id };
  });
}

function validMappingFields(snapshot) {
  if (!validFormSnapshot(snapshot, { allowUnreadable: true })) return false;
  const strings = (items, count, length) => Array.isArray(items) && items.length <= count
    && items.every(item => typeof item === "string" && item.length <= length);
  return snapshot.fields.every(({ mapping }) => isFormId(mapping?.id)
    && strings([mapping.name, mapping.htmlId], 2, 100)
    && (mapping.locator == null || (typeof mapping.locator === "string" && mapping.locator.length <= 4000))
    && (mapping.hints === null || strings(mapping.hints, 10, 120)) && strings(mapping.autocomplete, 8, 100))
    && new Set(snapshot.fields.map(({ mapping }) => mapping.id)).size === snapshot.fields.length;
}

export async function digest(value) {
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

function mappedValue(field) {
  let value = field.value;
  if (Array.isArray(value)) {
    if (!value.some(option => option.value.trim())) value = "";
    else value = field.kind === "select-multiple"
      ? JSON.stringify(value.map(option => option.value)) : value[0].value;
  } else if (typeof value === "boolean") {
    value = String(value);
  }
  return referenceText(value);
}

function compareMappedValue(field, expected, options) {
  const actual = mappedValue(field);
  if (actual === null) return { expected, actual, status: "not-verified", reason: "value-unavailable", position: null };
  if (!actual.trim()) return { expected, actual, status: "not-verified", reason: "empty-value", position: null };
  return { expected, actual, ...compareReference(expected, actual, options) };
}

export async function handleFieldMapping(page, message, sendPage, getExclusions, importTarget) {
  if (!page) return { status: "disconnected" };
  if (message.action === "forms") {
    const forms = await listForms(sendPage);
    return forms ? { status: "ok", documentId: page.documentId, forms } : { status: "unavailable" };
  }
  const { action, tabId, documentId, formId, profileId, fieldId, referenceId, referenceName } = message;
  const structure = action === "structure";
  const review = action === "confirm" || action === "reject";
  const scopedReview = message.suggestionScope !== undefined;
  if (scopedReview && (!review || typeof message.suggestionScope !== "string"
    || !/^[a-f0-9]{64}$/.test(message.suggestionScope))) return { status: "target-changed" };
  if (page.documentId !== documentId || !isFormId(formId) || (importTarget && !structure)
    || !["detect", "structure", "confirm", "reject", "save", "reuse", "delete", "verify-all", "verify-field", "locate"].includes(action)) {
    return { status: "unavailable" };
  }
  const { profiles, activeId, revision } = importTarget?.state ?? await getReferenceState();
  const profile = importTarget?.profile ?? profiles.find(item => item.id === activeId);
  if (action === "locate") {
    const mapping = page.fieldMapping;
    const decision = mapping?.decisions.find(item => item.fieldId === fieldId && item.referenceId);
    if (!isFormId(fieldId) || !profile || profile.id !== profileId || mapping?.profileId !== profile.id
      || mapping.formId !== formId || !decision) return { status: "field-unavailable" };
    const reply = await sendPage({ type: "go-to-form-field", formId, fieldId, mapped: true,
      fromSaved: decision.fromSaved === true, exclusions: await getExclusions() });
    return { status: reply?.status === "ok" ? "ok" : "field-unavailable" };
  }
  const verifying = action === "verify-all" || action === "verify-field";
  if (((structure || review || verifying || action === "save" || action === "reuse") && (!profile || profile.id !== profileId))
    || ((review || action === "verify-field") && !isFormId(fieldId))) {
    return { status: "target-changed" };
  }
  const exclusions = await getExclusions();
  const reply = await sendPage({ type: structure ? "read-mapping-structure" : "detect-fields", formId, exclusions,
    ...(scopedReview && { includeStructure: true }),
    ...(importTarget && message.readFields && { readFields: message.readFields }) });
  if (reply?.status === "form-unavailable") {
    if (!structure && !scopedReview && page.fieldMapping?.formId === formId) {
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
  const fieldsById = new Map(snapshot.fields.map(field => [field.mapping.id, field]));
  const decisions = new Map();
  const sameMapping = previous?.formId === formId && previous.profileId === profile?.id;
  const hasSavedDecision = sameMapping && previous.decisions.some(item => item.fromSaved);
  const checkSaved = !snapshot.skipped && (hasSavedDecision || action === "save" || template);
  const [webpage, legacy, canonical] = checkSaved ? await Promise.all([
    indexMappings(snapshot.fields, field => field.mapping.locator),
    indexMappings(references, legacyIdentity),
    indexMappings(references, reference => canonicalIdentity(reference, references, profile?.id))
  ]) : [];
  function referencesFor(association) {
    const lookup = association.targetVersion === 1 ? canonical : legacy;
    return lookup.index.get(association.referenceKey) ?? [];
  }
  let missingMappings = 0;
  if (sameMapping) {
    for (const decision of previous.decisions) {
      const reference = referenceById.get(decision.referenceId);
      const field = fieldsById.get(decision.fieldId);
      let ambiguousSaved = false;
      if (decision.fromSaved) {
        const targets = checkSaved && referencesFor(decision.savedTarget ?? { referenceKey: legacy.keys.get(reference) });
        ambiguousSaved = !checkSaved || webpage.index.get(webpage.keys.get(field))?.length !== 1
          || targets.length !== 1 || targets[0] !== reference;
      }
      if ((!field || ambiguousSaved) && decision.referenceId !== null) missingMappings++;
      if (field && !ambiguousSaved && (decision.referenceId === null
        || (reference?.name === decision.referenceName && (importTarget || reference.value.trim())))) decisions.set(decision.fieldId, decision);
    }
  }
  const unresolved = [];
  const reusable = new Map();
  if (action === "delete" || action === "reuse" || action === "save") {
    if (!contextKey) return { status: "unnamed-form" };
    if (message.templateKey !== contextKey) return { status: "target-changed" };
    if (action !== "save" && !template) return { status: "no-saved-mappings" };
    if (action === "save" && snapshot.skipped) return { status: "incomplete-form" };
  }
  if (action === "delete") {
    saved.splice(templateIndex, 1);
    await saveMappings(saved);
    template = undefined;
  } else if (template && snapshot.skipped) {
    if (action === "reuse") decisions.clear();
    for (const [index] of template.fields.entries()) unresolved.push({
      label: "Saved association " + (index + 1), reason: "The complete form could not be checked for duplicate fields."
    });
  } else if (action === "save" || template) {
    if (action === "save") {
      const fields = [];
      for (const decision of decisions.values()) {
        if (decision.referenceId === null) continue;
        const field = fieldsById.get(decision.fieldId);
        const reference = referenceById.get(decision.referenceId);
        const fieldKey = webpage.keys.get(field);
        const canonicalKey = canonical.keys.get(reference);
        const association = canonicalKey ? { referenceKey: canonicalKey, targetVersion: 1 }
          : { referenceKey: legacy.keys.get(reference) };
        if (webpage.index.get(fieldKey)?.length !== 1 || referencesFor(association).length !== 1) {
          return { status: "ambiguous-save" };
        }
        fields.push({ fieldKey, ...association });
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
        const referenceFields = referencesFor(association);
        const [field] = fields;
        const [reference] = referenceFields;
        let reason = "";
        if (fields.length === 0) reason = "Webpage field is missing or excluded.";
        else if (fields.length > 1) reason = "Webpage field is ambiguous.";
        else if (referenceFields.length > 1) reason = "Reference field is ambiguous.";
        else if (!reference || (!importTarget && !reference.value.trim())) reason = "Reference field is missing or empty.";
        if (reason) unresolved.push({ label: fields.length === 1 ? field.label : "Saved association " + (index + 1), reason });
        else {
          reusable.set(field.mapping.id, reference.id);
          if (action === "reuse") decisions.set(field.mapping.id, { fieldId: field.mapping.id,
            referenceId: reference.id, referenceName: reference.name, fromSaved: true, savedTarget: {
              referenceKey: association.referenceKey, ...(association.targetVersion === 1 && { targetVersion: 1 })
            } });
        }
      }
    }
  }
  if (structure || scopedReview) {
    // On an incomplete scan uniqueness and eligibility cannot be established.
    if (snapshot.skipped) return { status: scopedReview ? "target-changed" : "incomplete-form" };
    const deterministic = suggestMappings(snapshot.fields, references, Boolean(importTarget));
    const sources = [];
    const rows = [];
    const selected = new Set(importTarget ? message.readFields ?? [] : []);
    for (const [index, field] of snapshot.fields.entries()) {
      const { mapping, structure: metadata, kind } = field;
      const decision = decisions.get(mapping.id);
      const savedReference = reusable.get(mapping.id);
      const suggestion = deterministic[index];
      if (importTarget) {
        const referenceId = decision ? decision.referenceId : savedReference ?? suggestion.referenceId ?? null;
        const origin = decision ? (decision.referenceId ? (decision.fromSaved ? "saved" : "confirmed") : "rejected")
          : savedReference ? "saved" : suggestion.status;
        const value = selected.has(mapping.id) ? mappedValue(field) : null;
        rows.push({ id: mapping.id, label: field.label, referenceId, origin,
          ...(selected.has(mapping.id) && { value: value?.trim() ? value : null }) });
      }
      if (decision || savedReference || suggestion.status === "suggested") continue;
      if (!metadata || typeof metadata.label !== "string" || metadata.label.length > 100
        || typeof metadata.group !== "string" || metadata.group.length > 100 || typeof metadata.required !== "boolean") {
        return { status: "unavailable" };
      }
      sources.push({ id: mapping.id, kind, order: index + 1,
        label: metadata.label, group: metadata.group, required: metadata.required, autocomplete: mapping.autocomplete });
    }
    const targets = references.filter(reference => importTarget || reference.value.trim()).map(reference => {
      const definition = canonicalFieldFor(reference, references);
      return { id: reference.id, name: reference.name, canonicalKey: definition?.key, aliases: reference.aliases,
        description: reference.description };
    });
    const title = typeof reply.title === "string" && reply.title.length <= 100 ? reply.title : "";
    const scope = await digest(JSON.stringify([profile, revision, tabId, documentId, message.recordId ?? null,
      formId, exclusions, template, await getReferenceTemplates(),
      title, snapshot.fields.map(field => [field.mapping.id, field.structure]),
      ...(importTarget ? [activeId, importTarget.templateId,
        rows.map(row => [row.id, row.referenceId, row.origin])] : [])]));
    if (structure) return { status: "ok", title, sources, targets, scope, ...(importTarget && { rows }) };
    // The reviewed scope and the decision use the same local DOM snapshot.
    if (scope !== message.suggestionScope || !sources.some(field => field.id === fieldId)) return { status: "target-changed" };
  }
  if (review) {
    if (!fieldsById.has(fieldId)) return { status: "target-changed" };
    const reference = referenceById.get(referenceId);
    if (action === "confirm" && (!reference?.value.trim() || reference.name !== referenceName)) {
      return { status: "target-changed" };
    }
    decisions.set(fieldId, action === "confirm"
      ? { fieldId, referenceId, referenceName: reference.name } : { fieldId, referenceId: null });
  }
  const results = new Map();
  if (sameMapping) {
    for (const entry of previous.results ?? []) {
      if (decisions.get(entry.fieldId)?.referenceId === entry.referenceId
        && referenceById.get(entry.referenceId)?.value === entry.expected) results.set(entry.fieldId, entry);
    }
  }
  let checked = 0;
  if (verifying) {
    const checkedAt = Date.now();
    for (const decision of decisions.values()) {
      if (!decision.referenceId || (action === "verify-field" && fieldId !== decision.fieldId)) continue;
      const field = fieldsById.get(decision.fieldId);
      const expected = referenceById.get(decision.referenceId).value;
      results.set(decision.fieldId, { fieldId: decision.fieldId, referenceId: decision.referenceId, checkedAt,
        ...compareMappedValue(field, expected, page.verification ?? {}) });
      checked++;
    }
  }
  if (decisions.size) {
    const fieldMapping = { formId, profileId: profile.id, decisions: [...decisions.values()],
      ...(results.size && { results: [...results.values()] }) };
    if (JSON.stringify(previous) !== JSON.stringify(fieldMapping)) await setPage(tabId, { ...page, fieldMapping });
  } else if (previous) {
    const { fieldMapping, ...current } = page;
    await setPage(tabId, current);
  }
  const suggestions = snapshot.skipped ? [] : suggestMappings(snapshot.fields, references);
  const fields = snapshot.fields.map(({ label, value, mapping }, index) => {
    const decision = decisions.get(mapping.id);
    const reference = referenceById.get(decision?.referenceId);
    const verification = results.get(mapping.id) ?? { status: "not-verified",
      reason: reference ? "not-run" : "not-confirmed", expected: reference?.value ?? null, actual: null };
    return { id: mapping.id, label, value, name: mapping.name, htmlId: mapping.htmlId,
      verification,
      ...(decision ? { status: decision.referenceId === null ? "rejected" : "confirmed", referenceId: decision.referenceId }
        : suggestions[index] ?? { status: "unmapped", reason: "The form read was incomplete. Review this field manually." }) };
  });
  const mapped = fields.filter(field => field.status === "confirmed").length;
  const matched = fields.filter(field => field.verification.status === "matched").length;
  const mismatched = fields.filter(field => field.verification.status === "mismatched").length;
  const overview = { detected: fields.length, mapped, unmapped: fields.length - mapped,
    matched, mismatched, unverified: fields.length - matched - mismatched };
  return { status: "ok", documentId, formId, profileId: profile?.id ?? null, profileName: profile?.name ?? null,
    references: references.map(({ id, name, value }) => ({ id, name, empty: !value.trim() })),
    fields, skipped: snapshot.skipped, hasSaved: Boolean(template), unresolved, templateKey: contextKey,
    overview, checked, missingMappings,
    canSaveContext: Boolean(contextKey),
    canSave: Boolean(contextKey && !snapshot.skipped && [...decisions.values()].some(item => item.referenceId !== null)) };
}

export function setupFieldMapping(send, context, semantic) {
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
  const verifyAll = document.querySelector("#mapping-verify-all");
  const suggest = document.querySelector("#mapping-ai");
  const coverage = document.querySelector("#mapping-coverage");
  const counts = document.querySelector("#mapping-counts");
  const filter = document.querySelector("#mapping-filter");
  const filterEmpty = document.querySelector("#mapping-filter-empty");
  let documentId;
  let recordId;
  let revision = 0;
  let view;
  let port;
  let picked;
  let aiSuggestions;

  function clearSuggestions() {
    if (!aiSuggestions) return;
    aiSuggestions = undefined;
    renderFields();
  }

  function resetSemantic() {
    clearSuggestions();
    semantic?.invalidate("verification");
  }

  function option(value, label) {
    const item = document.createElement("option");
    item.value = value;
    item.textContent = label;
    return item;
  }

  function clearPage() {
    resetSemantic();
    revision++;
    clearPick();
    actions.hidden = true;
    view = undefined;
    documentId = undefined;
    recordId = undefined;
    controls.disabled = false;
    form.replaceChildren(option("", "Choose a form"));
    form.disabled = refresh.disabled = true;
    filter.value = "all";
    filterEmpty.hidden = true;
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
    const reply = await send({ type: "verification-mapping", ...context(), action, recordId, ...data });
    if (current !== revision) return null;
    controls.disabled = false;
    if (reply.status === "ok") return reply;
    if (!["unnamed-form", "ambiguous-save", "no-confirmations", "no-saved-mappings", "saved-limit", "incomplete-form",
      "confirm-profile", "field-unavailable"].includes(reply.status)) {
      resetSemantic();
      results.replaceChildren();
      filterEmpty.hidden = true;
      actions.hidden = true;
      view = undefined;
    }
    status.textContent = {
      disconnected: "Connect to the page before finding forms.",
      "form-unavailable": "The form changed. Choose Find forms again.",
      "target-changed": "The field or reference changed. Refresh fields and review the mapping again.",
      "confirm-profile": "Confirm the reference profile at the top of Form Helper before verifying.",
      "field-unavailable": "This field is missing, excluded or ambiguous. Refresh fields and review the mapping.",
      "unnamed-form": "This form has no unique identifier for saved mappings.",
      "ambiguous-save": "A confirmed field has no unique saved identifier. Review the mappings before saving.",
      "no-confirmations": "Confirm at least one mapping before saving.",
      "no-saved-mappings": "No saved mappings are available for this form.",
      "incomplete-form": "The complete form could not be checked for duplicate fields. Mappings cannot be saved.",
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
    value.textContent = "Page value at last read: " + (field.value === null ? "Unavailable" : displayValue(field.value));
    const state = document.createElement("p");
    const suggestion = ["unmapped", "ambiguous"].includes(field.status) && aiSuggestions?.fields.get(field.id);
    const suggestionScope = suggestion ? aiSuggestions.scope : undefined;
    state.textContent = suggestion ? "AI suggestion · Review required. " + suggestion.reason : {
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
    picker.value = field.referenceId ?? suggestion?.referenceId ?? "";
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
      view.references.find(reference => reference.id === picker.value)?.name, suggestionScope));
    row.append(label, identifiers, value, state, picker, confirm);
    if (suggestion || field.status === "suggested" || field.status === "confirmed") {
      const reject = document.createElement("button");
      reject.type = "button";
      reject.textContent = field.status === "confirmed" ? "Remove mapping" : "Reject suggestion";
      reject.setAttribute("aria-label", reject.textContent + " for " + fieldName);
      reject.addEventListener("click", () => detect("reject", field.id, null, view.profileId, undefined, suggestionScope));
      row.append(reject);
    }
    const result = field.verification;
    const indicator = document.createElement("p");
    indicator.className = "verification-indicator";
    indicator.dataset.status = result.status;
    indicator.textContent = statusLabels[result.status];
    row.append(indicator);
    if (field.status === "confirmed") {
      const values = document.createElement("dl");
      const pairs = [["Expected", result.expected]];
      if (result.checkedAt) pairs.push(["Actual when checked", result.actual]);
      for (const [term, text] of pairs) {
        const name = document.createElement("dt");
        name.textContent = term;
        const description = document.createElement("dd");
        description.textContent = text === null ? "Unavailable" : displayValue(text);
        values.append(name, description);
      }
      row.append(values);
    }
    const explanation = document.createElement("p");
    explanation.textContent = verificationExplanation(result);
    row.append(explanation);
    if (result.checkedAt) {
      const time = document.createElement("p");
      time.textContent = "Checked " + new Date(result.checkedAt).toLocaleString();
      row.append(time);
    }
    if (field.status === "confirmed") {
      const verify = document.createElement("button");
      verify.type = "button";
      verify.textContent = result.checkedAt ? "Verify again" : "Verify field";
      verify.setAttribute("aria-label", verify.textContent + " for " + fieldName);
      verify.addEventListener("click", () => detect("verify-field", field.id, null, view.profileId));
      const locate = document.createElement("button");
      locate.type = "button";
      locate.textContent = "Locate Field";
      locate.setAttribute("aria-label", "Locate " + fieldName);
      locate.addEventListener("click", async () => {
        const reply = await request("locate", { documentId, formId: view.formId, fieldId: field.id, profileId: view.profileId });
        if (reply) status.textContent = "Field highlighted on the page.";
      });
      row.append(verify, locate);
    }
    return row;
  }

  function renderFields() {
    if (!view) return;
    const fields = view.fields.filter(field => {
      if (filter.value === "mapped") return field.status === "confirmed";
      if (filter.value === "unmapped") return field.status !== "confirmed";
      if (filter.value === "mismatched") return field.verification.status === "mismatched";
      return true;
    });
    filterEmpty.hidden = Boolean(fields.length || !view.fields.length);
    results.replaceChildren(...fields.map(field => renderField(field, view)));
  }

  async function detect(action = "detect", fieldId, referenceId, profileId, referenceName, suggestionScope) {
    if (!form.value || !documentId) return;
    clearPick();
    const reply = await request(action, { documentId, formId: form.value, fieldId, referenceId, profileId, referenceName,
      templateKey: view?.templateKey, ...(suggestionScope && { suggestionScope }) });
    if (!reply) return;
    view = reply;
    status.textContent = reply.fields.length === 1 ? "1 eligible field detected." : reply.fields.length + " eligible fields detected.";
    if (!reply.profileId) status.textContent += " Choose a reference profile before mapping.";
    if (reply.skipped) status.textContent += " Some fields were unavailable or exceeded the capture limits.";
    if (reply.missingMappings) status.textContent += " Some previous mappings could not be revalidated.";
    if (reply.canSaveContext === false) status.textContent += " This form has no unique saved-mapping identifier.";
    if (action === "save") status.textContent += " Confirmed mappings saved for this form.";
    if (action === "reuse") status.textContent += " Saved mappings reviewed against this form and profile.";
    if (action === "delete") status.textContent += " Saved mappings deleted.";
    if (action === "verify-all" || action === "verify-field") {
      status.textContent += reply.checked ? ` Checked ${reply.checked} confirmed ${reply.checked === 1 ? "mapping" : "mappings"}.`
        : " No current confirmed mappings to check.";
    }
    const { detected, mapped, unmapped, matched, mismatched, unverified } = reply.overview;
    coverage.textContent = `Detected ${detected} · Mapped ${mapped} · Unmapped ${unmapped}`;
    counts.textContent = `Matched ${matched} · Mismatched ${mismatched} · Unverified ${unverified}`;
    verifyAll.disabled = mapped === 0;
    if (suggest) suggest.disabled = !reply.profileId || !reply.references.some(reference => !reference.empty)
      || !reply.fields.some(field => field.status === "unmapped" || field.status === "ambiguous");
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
    renderFields();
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
  verifyAll.addEventListener("click", () => detect("verify-all", undefined, undefined, view?.profileId));
  filter.addEventListener("change", renderFields);

  find.addEventListener("click", async () => {
    const previousForm = form.value;
    const previousDocument = documentId;
    clearPage();
    const reply = await request("forms");
    if (!reply) return;
    documentId = reply.documentId;
    recordId = reply.recordId;
    form.append(...reply.forms.map(item => option(item.id, item.label)));
    form.disabled = !reply.forms.length;
    if (reply.forms.length === 1) form.value = reply.forms[0].id;
    else if (previousDocument === documentId && reply.forms.some(item => item.id === previousForm)) form.value = previousForm;
    refresh.disabled = !form.value;
    if (form.value) await detect();
    else status.textContent = reply.forms.length ? "Choose a form to detect fields." : "No standard HTML forms found.";
  });
  form.addEventListener("change", () => {
    resetSemantic();
    clearPick();
    actions.hidden = true;
    view = undefined;
    filter.value = "all";
    filterEmpty.hidden = true;
    results.replaceChildren();
    refresh.disabled = !form.value;
    status.textContent = form.value ? "" : "Choose a form to detect fields.";
    detect();
  });
  refresh.addEventListener("click", () => detect());
  suggest?.addEventListener("click", () => {
    if (!view?.profileId || !documentId || !form.value) return;
    clearPick();
    const binding = { ...context(), documentId, recordId: recordId ?? null, formId: form.value, profileId: view.profileId };
    const current = () => context().tabId === binding.tabId && documentId === binding.documentId
      && (recordId ?? null) === binding.recordId && form.value === binding.formId && view?.profileId === binding.profileId;
    semantic?.prepare({
      binding, owner: "verification", task: "Verification mapping",
      contextLabel: [form.selectedOptions[0]?.textContent, view.profileName].filter(Boolean).join(" → "),
      load: async () => current() ? send({ type: "verification-mapping", action: "structure", ...binding }) : { status: "stale" },
      apply: (scope, fields) => {
        if (!current()) return false;
        aiSuggestions = { scope, fields };
        renderFields();
        return true;
      },
      clear: clearSuggestions
    });
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (!documentId) return;
    const { tabId } = context();
    const page = changes[PAGE_PREFIX + tabId];
    const record = changes[RECORD_PREFIX + tabId];
    if (area === "session" && ((page && page.newValue?.documentId !== documentId)
      || (record && record.newValue?.id !== recordId))) {
      clearPage();
    } else if ((area === "session" && Object.hasOwn(changes, REFERENCES_KEY))
      || (area === "local" && Object.hasOwn(changes, EXCLUSIONS_KEY))) {
      resetSemantic();
      revision++;
      clearPick();
      actions.hidden = true;
      view = undefined;
      controls.disabled = false;
      results.replaceChildren();
      filterEmpty.hidden = true;
      status.textContent = "Reference or privacy settings changed. Refresh fields.";
    }
  });
  return { clearPage };
}

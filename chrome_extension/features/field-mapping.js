import {
  EXCLUSIONS_KEY, PAGE_PREFIX, REFERENCES_KEY, getReferenceState, isFormId, setPage, validFormSnapshot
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
    && (mapping.hints === null || strings(mapping.hints, 10, 120)) && strings(mapping.autocomplete, 8, 100))
    && new Set(snapshot.fields.map(({ mapping }) => mapping.id)).size === snapshot.fields.length;
}

export async function handleFieldMapping(page, message, sendPage, getExclusions) {
  if (!page) return { status: "disconnected" };
  if (message.action === "forms") {
    const forms = await listForms(sendPage);
    return forms ? { status: "ok", documentId: page.documentId, forms } : { status: "unavailable" };
  }
  const { action, tabId, documentId, formId, profileId, fieldId, referenceId, referenceName } = message;
  if (page.documentId !== documentId || !isFormId(formId) || !["detect", "confirm", "reject"].includes(action)) {
    return { status: "unavailable" };
  }
  const { profiles, activeId } = await getReferenceState();
  const profile = profiles.find(item => item.id === activeId);
  if (action !== "detect" && (!profile || profile.id !== profileId || !isFormId(fieldId))) {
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
  if (action !== "detect") {
    if (!ids.has(fieldId)) return { status: "target-changed" };
    const reference = referenceById.get(referenceId);
    if (action === "confirm" && (!reference?.value.trim() || reference.name !== referenceName)) {
      return { status: "target-changed" };
    }
    decisions.set(fieldId, action === "confirm"
      ? { fieldId, referenceId, referenceName: reference.name } : { fieldId, referenceId: null });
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
    fields, skipped: snapshot.skipped };
}

export function setupFieldMapping(send, context) {
  const controls = document.querySelector("#mapping-controls");
  const find = document.querySelector("#mapping-find");
  const form = document.querySelector("#mapping-form");
  const refresh = document.querySelector("#mapping-refresh");
  const status = document.querySelector("#mapping-status");
  const results = document.querySelector("#mapping-fields");
  let documentId;
  let revision = 0;

  function option(value, label) {
    const item = document.createElement("option");
    item.value = value;
    item.textContent = label;
    return item;
  }

  function clearPage() {
    revision++;
    documentId = undefined;
    controls.disabled = false;
    form.replaceChildren(option("", "Choose a form"));
    form.disabled = refresh.disabled = true;
    results.replaceChildren();
    status.textContent = "";
  }

  async function request(action, data) {
    const current = ++revision;
    controls.disabled = true;
    const reply = await send({ type: "verification-mapping", ...context(), action, ...data });
    if (current !== revision) return null;
    controls.disabled = false;
    if (reply.status === "ok") return reply;
    results.replaceChildren();
    status.textContent = {
      disconnected: "Connect to the page before finding forms.",
      "form-unavailable": "The form changed. Choose Find forms again.",
      "target-changed": "The field or reference changed. Refresh fields and review the mapping again."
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
    const reply = await request(action, { documentId, formId: form.value, fieldId, referenceId, profileId, referenceName });
    if (!reply) return;
    status.textContent = reply.fields.length === 1 ? "1 eligible field detected." : reply.fields.length + " eligible fields detected.";
    if (!reply.profileId) status.textContent += " Choose a reference profile before mapping.";
    if (reply.skipped) status.textContent += " Some fields were unavailable or exceeded the capture limits.";
    results.replaceChildren(...reply.fields.map(field => renderField(field, reply)));
  }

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
      controls.disabled = false;
      results.replaceChildren();
      status.textContent = "Reference or privacy settings changed. Refresh fields.";
    }
  });
  return { clearPage };
}

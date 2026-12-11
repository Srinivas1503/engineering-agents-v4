import {
  PAGE_PREFIX, REFERENCES_KEY, SAVED_PROFILES_KEY, VERIFICATION_LIMIT,
  getReferenceState, referenceText, setPage
} from "../storage.js";

const pendingReasons = new Set(["ambiguous", "choose-field", "no-fields", "suggested-field"]);
const defaultChecklist = { entries: [], ignoreCase: false, normalizeWhitespace: false };

export function fieldKey(name) {
  return name.replace(/([A-Z])([A-Z][a-z])/g, "$1 $2").replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/[_\s-]+/g, " ").trim().toLowerCase();
}

export function referenceCandidates(fields, hints) {
  if (!Array.isArray(hints) || hints.length > 10
    || hints.some(hint => typeof hint !== "string" || hint.length > 100)) return [];
  const keys = new Set(hints.map(fieldKey).filter(Boolean));
  return fields.filter(field => keys.has(fieldKey(field.name)));
}

export function compareReference(expected, actual, { ignoreCase, normalizeWhitespace }) {
  if (expected === actual) return { status: "matched", reason: "exact", position: null };
  const normalize = text => {
    if (normalizeWhitespace) text = text.trim().replace(/\s+/g, " ");
    return ignoreCase ? text.toLowerCase() : text;
  };
  const left = Array.from(normalize(expected));
  const right = Array.from(normalize(actual));
  let index = 0;
  while (index < left.length && index < right.length && left[index] === right[index]) index++;
  if (index === left.length && index === right.length) return { status: "matched", reason: "normalized", position: null };
  return { status: "mismatched", reason: "different", position: index + 1 };
}

async function activeReference() {
  const { profiles, activeId } = await getReferenceState();
  return profiles.find(profile => profile.id === activeId) ?? null;
}

function setComparison(entry, field, options) {
  return {
    ...entry, fieldId: field.id, fieldName: field.name, expected: field.value,
    ...compareReference(field.value, entry.actual, options)
  };
}

export async function addVerification(page, actual, hints) {
  if (referenceText(actual) === null || !actual.trim()) return { result: "verification-invalid" };
  const checklist = page.verification ?? defaultChecklist;
  if (checklist.entries.length >= VERIFICATION_LIMIT) return { result: "verification-full" };
  const profile = await activeReference();
  const candidates = referenceCandidates(profile?.fields ?? [], hints);
  const reason = !profile ? "no-profile" : !profile.fields.length ? "no-fields"
    : candidates.length > 1 ? "ambiguous" : "choose-field";
  let entry = {
    id: crypto.randomUUID(), profileId: profile?.id ?? null, fieldId: null, fieldName: null,
    actual, expected: null, status: "not-verified", reason, position: null
  };
  if (candidates.length === 1 && candidates[0].value.trim()) {
    entry = { ...entry, reason: "suggested-field", suggestedFieldId: candidates[0].id };
  }
  return { result: "verification-added", verification: { ...checklist, entries: [...checklist.entries, entry] } };
}

export async function getVerificationView(page) {
  const profile = await activeReference();
  const checklist = page?.verification ?? defaultChecklist;
  const canCompare = profile && checklist.entries.some(item => item.profileId === profile.id && pendingReasons.has(item.reason));
  return {
    documentId: page?.documentId ?? null,
    profile: profile ? { id: profile.id, name: profile.name,
      fields: canCompare ? profile.fields.map(({ id, name, value }) => ({ id, name, empty: !value.trim() })) : [] } : null,
    ...checklist
  };
}

export async function updateVerification(page, { action, tabId, documentId, id, fieldId, option, enabled }) {
  if (!page || page.documentId !== documentId) return "unavailable";
  const current = page.verification ?? defaultChecklist;
  const checklist = { ...current };
  if (action === "clear") {
    checklist.entries = [];
  } else if (action === "options") {
    if (!["ignoreCase", "normalizeWhitespace"].includes(option) || typeof enabled !== "boolean") return "invalid";
    checklist[option] = enabled;
  } else if (action === "remove" || action === "compare") {
    const entry = current.entries.find(item => item.id === id);
    if (!entry) return "missing-item";
    if (action === "remove") {
      checklist.entries = current.entries.filter(item => item.id !== id);
    } else {
      const profile = await activeReference();
      const field = profile?.fields.find(item => item.id === fieldId);
      if (!pendingReasons.has(entry.reason) || profile?.id !== entry.profileId || !field?.value.trim()) return "cannot-compare";
      checklist.entries = current.entries.map(item => item.id === id ? setComparison(item, field, current) : item);
    }
  } else {
    return "invalid";
  }
  await setPage(tabId, { ...page, verification: checklist });
  return "ok";
}

export const statusLabels = { matched: "Matched", mismatched: "Mismatched", "not-verified": "Not verified" };
const explanations = {
  exact: "The checked value exactly matches the reference.",
  normalized: "The values match using the selected case or whitespace options.",
  ambiguous: "More than one reference field matches the label or name. Choose a field.",
  "choose-field": "The available label or name did not identify one reference field. Choose a field.",
  "suggested-field": "Review the suggested reference field, then choose Compare.",
  "no-fields": "The active profile has no reference fields. Add a field to compare.",
  "no-profile": "No reference profile was active. Select a profile and verify again.",
  "profile-changed": "The active profile changed. Verify the value again.",
  "field-changed": "The reference field changed or was removed. Verify the value again.",
  "exclusions-changed": "Field exclusions changed. Highlight the value again to verify it.",
  "empty-value": "The webpage field was empty when checked.",
  "value-unavailable": "The webpage value could not be compared.",
  "not-confirmed": "Confirm a mapping before verifying this field.",
  "not-run": "This mapping has no current verification result."
};

export function verificationExplanation(item) {
  return item.reason === "different"
    ? `The compared values differ at character ${item.position}.` : explanations[item.reason];
}
const errors = {
  unavailable: "The page changed or is disconnected. Connect to the current page.",
  "confirm-profile": "Confirm the reference profile at the top of Form Helper before verifying.",
  "missing-item": "That checklist item is no longer available.",
  "cannot-compare": "That field or selection is no longer available. Check the active profile."
};

export function setupVerification(send, context) {
  const profileName = document.querySelector("#verification-profile");
  const empty = document.querySelector("#verification-empty");
  const list = document.querySelector("#verification-list");
  const counts = document.querySelector("#verification-counts");
  const status = document.querySelector("#verification-status");
  const ignoreCase = document.querySelector("#verification-case");
  const whitespace = document.querySelector("#verification-whitespace");
  const clear = document.querySelector("#verification-clear");
  let version = 0;
  let documentId = null;

  function clearPage() {
    version++;
    documentId = null;
    list.replaceChildren();
    counts.textContent = "";
    empty.textContent = "Connect to a page to verify highlighted values.";
    ignoreCase.checked = whitespace.checked = false;
    ignoreCase.disabled = whitespace.disabled = clear.disabled = true;
    status.textContent = "";
  }

  async function update(action, properties = {}) {
    if (!documentId) return;
    const pageAtStart = documentId;
    const reply = await send({ type: "verification-update", ...context(), documentId, action, ...properties });
    if (documentId !== pageAtStart) return;
    status.textContent = reply.status === "ok" ? "" : (errors[reply.status] ?? "Could not update the checklist.");
    if (reply.status !== "ok") refresh();
  }

  function renderItem(item, profile, selectedField) {
    const row = document.createElement("li");
    const heading = document.createElement("div");
    heading.className = "verification-heading";
    if (item.fieldName) {
      const name = document.createElement("strong");
      name.textContent = item.fieldName;
      heading.append(name);
    }
    const indicator = document.createElement("span");
    indicator.className = "verification-indicator";
    indicator.dataset.status = item.status;
    indicator.textContent = statusLabels[item.status];
    heading.append(indicator);
    const values = document.createElement("dl");
    for (const [label, value] of [["Expected", item.expected], ["Actual", item.actual]]) {
      const term = document.createElement("dt");
      term.textContent = label;
      const description = document.createElement("dd");
      description.textContent = value === null ? "Unavailable" : (value === "" ? "(empty)" : value);
      values.append(term, description);
    }
    const explanation = document.createElement("p");
    explanation.textContent = item.reason === "no-fields" && profile?.fields.length
        ? "No reference fields were available at capture. Choose a field to compare."
        : verificationExplanation(item);
    row.append(heading, values, explanation);
    if (profile?.fields.length && pendingReasons.has(item.reason) && item.profileId === profile.id) {
      const picker = document.createElement("select");
      picker.setAttribute("aria-label", "Reference field");
      picker.dataset.verificationId = item.id;
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "Choose a reference field";
      picker.append(placeholder);
      for (const field of profile.fields) {
        const option = document.createElement("option");
        option.value = field.id;
        option.textContent = field.name + (field.empty ? " (empty)" : "");
        option.disabled = field.empty;
        picker.append(option);
      }
      const initial = selectedField ?? item.suggestedFieldId;
      if (profile.fields.some(field => field.id === initial && !field.empty)) picker.value = initial;
      const compare = document.createElement("button");
      compare.type = "button";
      compare.textContent = "Compare";
      compare.disabled = !picker.value;
      picker.addEventListener("change", () => { compare.disabled = !picker.value; });
      compare.addEventListener("click", () => update("compare", { id: item.id, fieldId: picker.value }));
      row.append(picker, compare);
    }
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => update("remove", { id: item.id }));
    row.append(remove);
    return row;
  }

  async function refresh() {
    const request = ++version;
    const reply = await send({ type: "verification-read", ...context() });
    if (version !== request) return;
    if (reply.status !== "ok") {
      clearPage();
      profileName.textContent = "";
      status.textContent = "Could not load the verification checklist.";
      return;
    }
    documentId = reply.documentId;
    profileName.textContent = reply.profile ? `Active profile: ${reply.profile.name}` : "No active reference profile.";
    ignoreCase.disabled = whitespace.disabled = !documentId;
    ignoreCase.checked = reply.ignoreCase;
    whitespace.checked = reply.normalizeWhitespace;
    clear.disabled = !reply.entries.length;
    const matched = reply.entries.filter(item => item.status === "matched").length;
    const mismatched = reply.entries.filter(item => item.status === "mismatched").length;
    counts.textContent = `Matched ${matched} · Mismatched ${mismatched}`;
    empty.textContent = !documentId ? "Connect to a page to verify highlighted values."
      : reply.entries.length ? "" : "Highlight a value, then choose Verify Against Reference.";
    const choices = new Map(Array.from(list.querySelectorAll("select[data-verification-id]"),
      picker => [picker.dataset.verificationId, picker.value]));
    list.replaceChildren(...reply.entries.map(item => renderItem(item, reply.profile, choices.get(item.id))));
  }

  clear.addEventListener("click", () => update("clear"));
  ignoreCase.addEventListener("change", () => update("options", { option: "ignoreCase", enabled: ignoreCase.checked }));
  whitespace.addEventListener("change", () => update("options", { option: "normalizeWhitespace", enabled: whitespace.checked }));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && Object.hasOwn(changes, SAVED_PROFILES_KEY)) refresh();
    if (area !== "session") return;
    const page = changes[PAGE_PREFIX + context().tabId];
    if (Object.hasOwn(changes, REFERENCES_KEY)
      || page?.oldValue?.documentId !== page?.newValue?.documentId
      || JSON.stringify(page?.oldValue?.verification) !== JSON.stringify(page?.newValue?.verification)) refresh();
  });
  return { clearPage, refresh };
}

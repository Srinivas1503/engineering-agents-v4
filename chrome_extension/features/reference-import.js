import { getReferenceState, getReferenceTemplates, isFormId, REFERENCE_FIELD_LIMIT, REFERENCES_KEY,
  REFERENCE_TEMPLATES_KEY, EXCLUSIONS_KEY, SAVED_MAPPINGS_KEY, PAGE_PREFIX, RECORD_PREFIX } from "../storage.js";
import { digest, handleFieldMapping } from "./field-mapping.js";
import { applyReferenceImport, getReferenceImportTarget } from "./references.js";

export async function handleReferenceImport(page, message, sendPage, getExclusions, recheck) {
  if (!page) return { status: "disconnected" };
  const { action, target, documentId, formId } = message;
  if (action === "forms") {
    const forms = await handleFieldMapping(page, message, sendPage, getExclusions);
    if (forms.status !== "ok") return forms;
    const [{ profiles, activeId }, templates] = await Promise.all([getReferenceState(), getReferenceTemplates()]);
    return { ...forms, activeId, profiles: profiles.map(({ id, name }) => ({ id, name })),
      templates: [{ id: "personal", name: "Personal Profile" }, ...templates.filter(item => item.id !== "personal")
        .map(({ id, name }) => ({ id, name }))] };
  }
  if (!["map", "preview", "apply"].includes(action) || page.documentId !== documentId || !isFormId(formId)) {
    return { status: "target-changed" };
  }
  const pairs = action === "map" ? [] : message.pairs;
  if (action !== "map" && (typeof message.scope !== "string" || !/^[a-f0-9]{64}$/.test(message.scope)
    || !Array.isArray(pairs) || !pairs.length || pairs.length > (action === "apply" ? REFERENCE_FIELD_LIMIT : 100)
    || pairs.some(pair => !isFormId(pair?.id) || typeof pair.referenceId !== "string" || pair.referenceId.length > 80
      || (action === "apply" && (typeof pair.proof !== "string" || !/^[a-f0-9]{64}$/.test(pair.proof))))
    || new Set(pairs.map(pair => pair.id)).size !== pairs.length
    || (action === "apply" && new Set(pairs.map(pair => pair.referenceId)).size !== pairs.length))) {
    return { status: "invalid-selection" };
  }
  const intended = await getReferenceImportTarget(target);
  if (intended.status !== "ok") return intended;
  const readStructure = () => handleFieldMapping(page, {
    action: "structure", tabId: message.tabId, recordId: message.recordId, documentId, formId, profileId: intended.profile.id,
    ...(pairs.length && { readFields: pairs.map(pair => pair.id) })
  }, sendPage, getExclusions, intended);
  const structure = await readStructure();
  if (structure.status !== "ok") return structure;
  if (action === "map") return { ...structure, name: intended.profile.name };
  if (structure.scope !== message.scope) return { status: "target-changed" };
  const rows = new Map(structure.rows.map(row => [row.id, row]));
  const targets = new Map(intended.profile.fields.map(field => [field.id, field]));
  const values = [];
  for (const pair of pairs) {
    const source = rows.get(pair.id), field = targets.get(pair.referenceId);
    if (!source || !field) return { status: "target-changed" };
    const value = source.value;
    const proof = value === null ? null : await digest(JSON.stringify([structure.scope, source.id, field.id, value]));
    if (action === "apply" && proof !== pair.proof) return { status: "values-changed" };
    values.push({ id: source.id, referenceId: field.id, value, proof, current: field.value });
  }
  if (action === "preview") return { status: "ok", values };
  return applyReferenceImport(intended, values, message.overwrite === true, async () => {
    if (!await recheck()) return "target-changed";
    // Check once more immediately before the batch write, after storage has
    // prepared invalidations. The page can change while the worker awaits them.
    const latest = await readStructure();
    if (latest.status !== "ok" || latest.scope !== structure.scope || !await recheck()) return "target-changed";
    const latestValues = new Map(latest.rows.map(row => [row.id, row.value]));
    return values.every(item => latestValues.get(item.id) === item.value) ? "ok" : "values-changed";
  });
}

const errors = {
  disconnected: "Connect to the tab with the source form.",
  "target-changed": "The form or target changed. Load mappings again.",
  "form-unavailable": "The form is unavailable. Find forms again.",
  "incomplete-form": "The form could not be read completely. Try a smaller form.",
  "invalid-name": "Enter a new profile name.",
  "duplicate-name": "That profile name is already in use.",
  "profile-limit": "The profile list is full.",
  "missing-profile": "Choose an existing profile or create a new one.",
  "invalid-template": "That template is unavailable. Find forms again.",
  "empty-template": "Choose a template with at least one enabled field.",
  "no-changes": "The selected values already match this profile.",
  "invalid-selection": "Select only one available source per target.",
  "confirm-overwrite": "Confirm that you want to replace the existing values."
};
const origins = {
  confirmed: "Confirmed mapping", saved: "Saved mapping", suggested: "Deterministic suggestion",
  ambiguous: "Ambiguous", unmapped: "Unresolved", rejected: "Previously rejected",
  ai: "AI suggestion", manual: "Manual choice"
};

export function setupReferenceImport(send, context, semantic) {
  const details = document.querySelector("#reference-import");
  const get = id => details.querySelector("#import-" + id);
  const controls = get("controls"), form = get("form"), target = get("target"), template = get("template"), name = get("name");
  const load = get("map"), ai = get("ai"), preview = get("preview"), apply = get("apply");
  const overwrite = get("overwrite"), overwriteLabel = get("overwrite-label");
  const list = get("rows"), general = get("status"), selection = get("selection");
  let revision = 0, connection, review, applying;
  const chooseMapping = "Choose at least one target field from the dropdowns to enable Preview values.";

  function option(value, label) {
    const item = document.createElement("option");
    item.value = value;
    item.textContent = label;
    return item;
  }

  function resetPreview() {
    if (review) {
      review.previewRevision++;
      review.proposed = null;
      review.selected.clear();
    }
    overwrite.checked = false;
  }

  function resetReview() {
    ++revision;
    review = undefined;
    applying = undefined;
    controls.disabled = false;
    semantic.invalidate("reference-import");
    resetPreview();
    render();
  }

  function clear(message = "") {
    connection = undefined;
    form.replaceChildren(option("", "Choose a form"));
    target.replaceChildren(option("", "Choose a profile"));
    template.replaceChildren();
    name.value = "";
    form.disabled = target.disabled = true;
    get("new").hidden = true;
    resetReview();
    general.textContent = message;
  }

  async function request(action, data = {}) {
    const operation = ++revision;
    controls.disabled = true;
    const response = await send({ type: "reference-import", action, ...context(), ...data });
    if (operation !== revision) return null;
    controls.disabled = false;
    return response;
  }

  function showError(reply) {
    if (["target-changed", "missing-profile", "form-unavailable", "invalid-template"].includes(reply.status)) resetReview();
    general.textContent = errors[reply.status] ?? "Could not complete the import. Try again.";
  }

  function pairs() {
    return review ? review.rows.filter(row => row.referenceId).map(row => ({ id: row.id, referenceId: row.referenceId })) : [];
  }

  function updateSelection() {
    const selected = review?.proposed ? [...review.selected].map(id => review.proposed.get(id)) : [];
    const conflicts = new Set(selected.map(item => item.referenceId)).size !== selected.length;
    const replaces = selected.some(item => item.current !== "" && item.current !== item.value);
    overwriteLabel.hidden = !replaces;
    if (!replaces) overwrite.checked = false;
    selection.textContent = conflicts ? "Choose only one source value for each target field."
      : review?.proposed ? `${selected.length} selected` : "";
    apply.disabled = !selected.length || conflicts || (replaces && !overwrite.checked);
  }

  function render(focusId) {
    load.disabled = !connection || !form.value || !target.value
      || (target.value === "new" && (!template.value || !name.value.trim()));
    ai.disabled = !review?.semanticIds.size || !review.rows.some(row => review.semanticIds.has(row.id) && row.origin !== "manual" && !row.referenceId);
    preview.disabled = !pairs().length;
    updateSelection();
    if (!review) {
      list.replaceChildren();
      return;
    }
    const counts = new Map();
    for (const pair of pairs()) counts.set(pair.referenceId, (counts.get(pair.referenceId) ?? 0) + 1);
    let focus;
    list.replaceChildren(...review.rows.map(row => {
      const li = document.createElement("li");
      const label = document.createElement("strong");
      label.textContent = row.label;
      const picker = document.createElement("select");
      picker.setAttribute("aria-label", "Target for " + row.label);
      picker.append(option("", "Leave unresolved"), ...review.targets.map(field => option(field.id, field.name)));
      picker.value = row.referenceId ?? "";
      if (row.id === focusId) focus = picker;
      picker.addEventListener("change", () => {
        row.referenceId = picker.value || null;
        row.origin = "manual";
        resetPreview();
        general.textContent = pairs().length ? "Preview values after changing mappings." : chooseMapping;
        render(row.id);
      });
      const origin = document.createElement("p");
      origin.textContent = row.referenceId ? origins[row.origin] ?? "Suggestion"
        : row.origin === "ambiguous" || row.origin === "rejected" ? origins[row.origin] : "Unresolved";
      if (counts.get(row.referenceId) > 1) origin.textContent += " · Multiple sources for this target";
      li.append(label, picker, origin);
      const proposed = review.proposed?.get(row.id);
      if (proposed) {
        const value = document.createElement("p");
        value.className = "import-value";
        value.textContent = proposed.value === null ? "Empty or unavailable source value." : "Proposed: " + proposed.value;
        li.append(value);
        if (proposed.value !== null) {
          const include = document.createElement("input");
          include.type = "checkbox";
          include.checked = review.selected.has(row.id);
          const choice = document.createElement("label");
          choice.className = "import-checkbox";
          choice.append(include, "Use this value");
          include.setAttribute("aria-label", "Use value from " + row.label);
          include.addEventListener("change", () => {
            if (include.checked) review.selected.add(row.id);
            else review.selected.delete(row.id);
            overwrite.checked = false;
            updateSelection();
          });
          li.append(choice);
          if (proposed.current && proposed.current !== proposed.value) {
            const current = document.createElement("p");
            current.className = "import-value";
            current.textContent = "Would replace: " + proposed.current;
            li.append(current);
          }
        }
      }
      return li;
    }));
    focus?.focus();
  }

  get("find").addEventListener("click", async () => {
    const source = context();
    clear();
    const reply = await request("forms", source);
    if (!reply) return;
    if (reply.status !== "ok") return showError(reply);
    connection = { ...source, documentId: reply.documentId, recordId: reply.recordId };
    form.replaceChildren(option("", "Choose a form"), ...reply.forms.map(item => option(item.id, item.label)));
    if (reply.forms.length === 1) form.value = reply.forms[0].id;
    form.disabled = !reply.forms.length;
    target.replaceChildren(...reply.profiles.map(item => option("profile:" + item.id, item.name)), option("new", "Create a new profile"));
    target.value = reply.activeId ? "profile:" + reply.activeId : "new";
    target.disabled = false;
    get("new").hidden = target.value !== "new";
    template.replaceChildren(...reply.templates.map(item => option(item.id, item.name)));
    general.textContent = reply.forms.length ? "Choose a form and target profile." : "No supported forms found.";
    render();
  });

  function changeTarget() {
    get("new").hidden = target.value !== "new";
    resetReview();
    general.textContent = "Load mappings for this form and profile.";
  }
  for (const control of [form, target, template]) control.addEventListener("change", changeTarget);
  name.addEventListener("input", changeTarget);
  overwrite.addEventListener("change", updateSelection);
  load.addEventListener("click", async () => {
    if (load.disabled) return;
    resetReview();
    const binding = { ...connection, formId: form.value, target: target.value === "new"
      ? { templateId: template.value, name: name.value.trim() } : { profileId: target.value.slice(8) } };
    const reply = await request("map", binding);
    if (!reply) return;
    if (reply.status !== "ok") return showError(reply);
    const prepared = semantic.prepareMetadata(reply);
    review = { binding, name: reply.name, scope: reply.scope, rows: reply.rows, targets: reply.targets, previewRevision: 0,
      semanticIds: new Set(prepared?.sourceIds.values() ?? []), selected: new Set() };
    const guidance = pairs().length ? "Review the mappings and use Preview values for mapped fields." : chooseMapping;
    general.textContent = !reply.rows.length ? "No eligible fields were found."
      : !reply.targets.length ? "Add reference fields to the target profile before importing."
        : reply.sources.length && !prepared ? `No remaining fields have usable metadata for Gemini. ${guidance}`
          : pairs().length ? `Review mappings for ${reply.name}.` : chooseMapping;
    render();
  });

  async function showPreview(changed = false) {
    if (!review) return;
    const reviewed = review;
    resetPreview();
    const previewRevision = reviewed.previewRevision;
    render();
    const reply = await request("preview", { ...reviewed.binding, scope: reviewed.scope, pairs: pairs() });
    if (!reply || review !== reviewed || reviewed.previewRevision !== previewRevision) return;
    if (reply.status !== "ok") return showError(reply);
    review.proposed = new Map(reply.values.map(item => [item.id, item]));
    general.textContent = changed ? "Source values changed. Review the refreshed values and select them again."
      : "Review the proposed values and select the fields to import.";
    render();
  }
  preview.addEventListener("click", () => showPreview());
  ai.addEventListener("click", () => {
    if (!review || ai.disabled) return;
    const reviewed = review;
    const binding = reviewed.binding;
    const ids = new Set(reviewed.rows.filter(row => reviewed.semanticIds.has(row.id) && !row.referenceId && row.origin !== "manual")
      .map(row => row.id));
    semantic.prepare({
      owner: "reference-import", task: "Reference profile mapping", binding,
      contextLabel: [form.selectedOptions[0]?.textContent, reviewed.name].filter(Boolean).join(" → "),
      load: async () => {
        if (review !== reviewed) return { status: "stale" };
        const reply = await send({ type: "reference-import", action: "map", ...binding });
        return reply.status === "ok" && reply.scope === reviewed.scope
          ? { ...reply, sources: reply.sources.filter(field => ids.has(field.id)) } : { status: "stale" };
      },
      apply: (scope, suggestions) => {
        if (review !== reviewed || scope !== reviewed.scope) return false;
        let changed = false;
        for (const row of review.rows) {
          const suggestion = suggestions.get(row.id);
          if (suggestion && !row.referenceId && row.origin !== "manual") {
            row.referenceId = suggestion.referenceId;
            row.origin = "ai";
            changed = true;
          }
        }
        if (changed) {
          resetPreview();
          general.textContent = "Review the AI suggestions and preview values before importing.";
          render();
        }
        return true;
      },
      clear: () => {
        if (review !== reviewed) return;
        let changed = false;
        for (const row of review.rows) if (row.origin === "ai") {
          row.referenceId = null;
          row.origin = "unmapped";
          changed = true;
        }
        if (changed) {
          resetPreview();
          render();
        }
      }
    });
  });

  apply.addEventListener("click", async event => {
    if (!event.isTrusted || !review?.proposed || apply.disabled) return;
    const reviewed = review;
    const chosen = [...review.selected].map(id => {
      const { referenceId, proof } = review.proposed.get(id);
      return { id, referenceId, proof };
    });
    applying = reviewed;
    const reply = await request("apply", { ...reviewed.binding, scope: reviewed.scope, pairs: chosen, overwrite: overwrite.checked });
    if (applying === reviewed) applying = undefined;
    if (!reply || review !== reviewed) return;
    if (reply.status === "values-changed") return showPreview(true);
    if (reply.status !== "ok") return showError(reply);
    clear(`Imported ${reply.count} ${reply.count === 1 ? "value" : "values"} into ${reply.name}. Save the profile on this device to keep the changes.`);
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (!connection) return;
    const { tabId } = context();
    if ((area === "session" && ((changes[PAGE_PREFIX + tabId] && changes[PAGE_PREFIX + tabId].newValue?.documentId !== connection.documentId)
      || (changes[RECORD_PREFIX + tabId] && (changes[RECORD_PREFIX + tabId].newValue?.id ?? null) !== connection.recordId)
      || (!applying && Object.hasOwn(changes, REFERENCES_KEY))))
      || (area === "local" && [EXCLUSIONS_KEY, REFERENCE_TEMPLATES_KEY, SAVED_MAPPINGS_KEY].some(key => Object.hasOwn(changes, key)))) {
      clear("The source or target changed. Find forms again.");
    }
  });
  clear();
  return { clear };
}

import {
  REFERENCE_FIELD_LIMIT, REFERENCE_TEMPLATE_LIMIT, REFERENCE_TEMPLATES_KEY,
  getReferenceTemplates, normalizeReferenceTemplate, referenceName, saveReferenceTemplates
} from "../storage.js";
import { isCustomKey, makeCustomKey, templateDefaults } from "./reference-schema.js";

const PERSONAL = "personal";
const NEW_TEMPLATE = "new";

export async function updateReferenceTemplates({ action, template }) {
  if (!["save", "reset", "delete"].includes(action) || typeof template?.id !== "string") return { status: "invalid" };
  const templates = await getReferenceTemplates();
  const existing = templates.find(item => item.id === template.id);
  if ((existing?.revision ?? null) !== template.revision) return { status: "template-changed" };
  const personal = template.id === PERSONAL;
  if (action === "save") {
    if (template.id !== NEW_TEMPLATE && !personal && !existing) return { status: "template-changed" };
    const next = normalizeReferenceTemplate({
      ...template, id: template.id === NEW_TEMPLATE ? crypto.randomUUID() : template.id, revision: crypto.randomUUID()
    });
    if (!next) return { status: "invalid-template" };
    if (["blank profile", ...(personal ? [] : ["personal profile"])].includes(next.name.toLowerCase())
      || templates.some(item => item !== existing && item.name.toLowerCase() === next.name.toLowerCase())) {
      return { status: "duplicate-name" };
    }
    if (next.fields.some(field => existing?.fields.some(old => old.origin && old.origin === field.origin && old.key !== field.key)
      || (field.origin && templates.some(item => item !== existing && item.fields.some(other => other.origin === field.origin))))) {
      return { status: "invalid-template" };
    }
    if (template.id === NEW_TEMPLATE && templates.filter(item => item.id !== PERSONAL).length >= REFERENCE_TEMPLATE_LIMIT) {
      return { status: "template-limit" };
    }
    const updated = existing ? templates.map(item => item === existing ? next : item) : [...templates, next];
    await saveReferenceTemplates(updated);
    return { status: "ok", templates: updated, id: next.id };
  }
  if ((action === "reset") !== personal || (!personal && !existing)) return { status: "invalid" };
  const updated = templates.filter(item => item !== existing);
  await saveReferenceTemplates(updated);
  return { status: "ok", templates: updated, id: PERSONAL };
}

export function setupReferenceTemplates(send, profileTemplate) {
  const details = document.querySelector("#reference-templates");
  const controls = details.querySelector("#template-controls");
  const get = name => controls.querySelector("#template-" + name);
  const picker = get("edit"), name = get("name"), field = get("field"), label = get("label");
  const enabled = get("enabled"), aliases = get("aliases"), description = get("description");
  const up = get("up"), down = get("down"), add = get("add"), remove = get("remove");
  const customName = get("custom-name");
  const reset = get("reset"), discard = get("discard"), deleteButton = get("delete");
  const status = details.querySelector("#template-status");
  let templates = [], draft, dirty = false, busy = false, loadId = 0, resetId = 0;

  function option(value, text) {
    const item = document.createElement("option");
    item.value = value;
    item.textContent = text;
    return item;
  }

  function updatePickers() {
    const selected = profileTemplate.value;
    const named = templates.filter(item => item.id !== PERSONAL);
    profileTemplate.replaceChildren(option("blank", "Blank Profile"), option(PERSONAL, "Personal Profile"),
      ...named.map(item => option(item.id, item.name)));
    if ([...profileTemplate.options].some(item => item.value === selected)) profileTemplate.value = selected;
    picker.replaceChildren(option(PERSONAL, "Personal Profile"), ...named.map(item => option(item.id, item.name)),
      option(NEW_TEMPLATE, "New template"));
  }

  function renderField(key) {
    field.replaceChildren(...draft.fields.map(item => option(item.key, (item.enabled ? "✓ " : "") + (item.name || "(unnamed field)"))));
    if (draft.fields.some(item => item.key === key)) field.value = key;
    const index = field.selectedIndex;
    const current = draft.fields[index];
    enabled.checked = current.enabled;
    label.value = current.name;
    aliases.value = current.aliases.join("\n");
    description.value = current.description;
    remove.disabled = !isCustomKey(current.key);
    up.disabled = index === 0;
    down.disabled = index === draft.fields.length - 1;
    customName.disabled = add.disabled = draft.fields.length >= REFERENCE_FIELD_LIMIT;
  }

  function edit(id, key) {
    const existing = templates.find(item => item.id === id);
    if (!existing && id !== NEW_TEMPLATE) id = PERSONAL;
    draft = existing ? structuredClone(existing) : {
      id, revision: null, name: id === PERSONAL ? "Personal Profile" : "", fields: templateDefaults(id === PERSONAL)
    };
    dirty = false;
    discard.disabled = true;
    picker.value = id;
    name.value = draft.name;
    customName.value = "";
    name.readOnly = id === PERSONAL;
    reset.hidden = id !== PERSONAL;
    deleteButton.hidden = !existing || id === PERSONAL;
    renderField(key);
  }

  async function refresh() {
    const request = ++loadId;
    const reply = await send({ type: "reference-templates-read" });
    if (request !== loadId || busy) return;
    if (reply.status !== "ok") {
      status.textContent = "Could not load saved templates.";
      return;
    }
    templates = reply.templates;
    updatePickers();
    if (!dirty) edit(draft?.id ?? PERSONAL, field.value);
    else {
      if (!Array.from(picker.options).some(item => item.value === draft.id)) {
        picker.append(option(draft.id, "Deleted template"));
      }
      picker.value = draft.id;
    }
    controls.disabled = false;
  }

  function markDirty() {
    dirty = true;
    discard.disabled = false;
    status.textContent = "";
  }

  controls.addEventListener("input", event => {
    if (!draft || ![name, label, aliases, description, enabled].includes(event.target)) return;
    const current = draft.fields[field.selectedIndex];
    draft.name = name.value;
    current.name = label.value;
    current.enabled = enabled.checked;
    current.aliases = aliases.value.split("\n").map(alias => alias.trim()).filter(Boolean);
    current.description = description.value;
    field.selectedOptions[0].textContent = (current.enabled ? "✓ " : "") + (current.name || "(unnamed field)");
    markDirty();
  });
  picker.addEventListener("change", () => {
    if (dirty && !window.confirm("Discard the unsaved template edits?")) {
      picker.value = draft.id;
      return;
    }
    edit(picker.value);
    status.textContent = "";
  });
  field.addEventListener("change", () => renderField(field.value));
  function move(offset) {
    const index = field.selectedIndex, other = index + offset;
    const current = draft.fields[index];
    [draft.fields[index], draft.fields[other]] = [draft.fields[other], current];
    renderField(current.key);
    if ((offset < 0 ? up : down).disabled) field.focus();
    markDirty();
  }
  up.addEventListener("click", () => move(-1));
  down.addEventListener("click", () => move(1));
  get("add-form").addEventListener("submit", event => {
    event.preventDefault();
    if (busy || add.disabled) return;
    const newName = referenceName(customName.value);
    if (!newName) {
      status.textContent = "Enter a field name of 1 to 100 characters.";
      customName.focus();
      return;
    }
    const key = makeCustomKey(newName, draft.fields);
    draft.fields.push({ key, name: newName, origin: crypto.randomUUID(), aliases: [], description: "", enabled: true });
    customName.value = "";
    renderField(key);
    get("label").focus();
    markDirty();
  });
  remove.addEventListener("click", () => {
    draft.fields.splice(field.selectedIndex, 1);
    renderField();
    field.focus();
    markDirty();
  });
  discard.addEventListener("click", () => {
    updatePickers();
    edit(draft.id);
    status.textContent = "Edits discarded.";
    picker.focus();
  });

  async function commit(action) {
    if (busy) return;
    if (action !== "save" && !window.confirm(action === "reset"
      ? "Reset the Personal Profile template to its defaults?" : "Delete this template? Existing profiles will keep their fields.")) return;
    busy = controls.disabled = true;
    ++loadId;
    const resetVersion = resetId;
    const template = action === "save" ? {
      ...draft, name: draft.name.trim(),
      fields: draft.fields.map(item => ({ ...item, name: item.name.trim(), description: item.description.trim() }))
    } : { id: draft.id, revision: draft.revision };
    const reply = await send({ type: "reference-templates-update", action, template });
    if (resetVersion !== resetId) return;
    busy = controls.disabled = false;
    if (reply.status === "ok") {
      templates = reply.templates;
      updatePickers();
      edit(reply.id, field.value);
      picker.focus();
    }
    status.textContent = ({
      ok: { save: "Template saved.", reset: "Personal Profile reset.", delete: "Template deleted." }[action],
      "invalid-template": "Check field names, aliases and descriptions. Included fields need distinct names.",
      "duplicate-name": "That template name is already in use.",
      "template-changed": "The saved template changed. Discard these edits and reopen it before saving.",
      "template-limit": "The template list is full."
    })[reply.status] ?? "Could not update templates.";
    if (reply.status === "ok" || reply.status === "template-changed") refresh();
  }

  get("save").addEventListener("click", () => commit("save"));
  reset.addEventListener("click", () => commit("reset"));
  deleteButton.addEventListener("click", () => commit("delete"));
  details.addEventListener("toggle", () => { if (details.open) refresh(); });
  function resetEditor() {
    ++loadId;
    ++resetId;
    busy = controls.disabled = false;
    templates = [];
    updatePickers();
    profileTemplate.value = "blank";
    edit(PERSONAL);
    status.textContent = "";
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !Object.hasOwn(changes, REFERENCE_TEMPLATES_KEY)) return;
    if (changes[REFERENCE_TEMPLATES_KEY].newValue === undefined) resetEditor();
    else refresh();
  });
  refresh();
  return resetEditor;
}

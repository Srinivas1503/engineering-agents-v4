import {
  CHECKPOINT_LIMIT, EXCLUSIONS_KEY, FORM_PREFIX, PAGE_PREFIX, RECORD_PREFIX, getFormSession, isFormId, referenceName,
  removeFormSession, setFormSession, validFormSnapshot
} from "../storage.js";

function isEmpty(value) {
  return Array.isArray(value) ? value.length === 0 : value === "" || value === false;
}

function sameValue(before, after) {
  if (!Array.isArray(before)) return before === after;
  if (!Array.isArray(after) || before.length !== after.length) return false;
  const remaining = new Map(after.map(option => [option.id, option]));
  const unmatched = before.filter(option => {
    if (remaining.get(option.id)?.value !== option.value) return true;
    remaining.delete(option.id);
    return false;
  });
  // Options can be rebuilt inside an otherwise unchanged select.
  const key = ({ value, label }) => JSON.stringify([value, label]);
  const keys = [...remaining.values()].map(key).sort();
  return unmatched.map(key).sort().every((value, index) => value === keys[index]);
}

export function compareForms(previous, current, includeUnchanged = false) {
  const remaining = new Map(current.fields.map(field => [field.id, field]));
  const changes = [];
  const unavailable = [];
  const rows = [];
  for (const before of previous.fields) {
    const after = remaining.get(before.id);
    remaining.delete(before.id);
    if (!after || before.kind !== after.kind) {
      unavailable.push({ label: before.label, reason: "Unavailable or replaced" });
    } else if (!sameValue(before.value, after.value)) {
      changes.push({
        id: after.id, label: after.label, before: before.value, after: after.value,
        status: isEmpty(before.value) ? "Populated" : isEmpty(after.value) ? "Cleared" : "Modified"
      });
      if (includeUnchanged) rows.push(changes.at(-1));
    } else if (includeUnchanged) {
      rows.push({ id: after.id, label: after.label, before: before.value, after: after.value, status: "Unchanged" });
    }
  }
  for (const field of remaining.values()) unavailable.push({ label: field.label, reason: "No matching snapshot field" });
  return { changes, unavailable, previousSkipped: previous.skipped, currentSkipped: current.skipped,
    ...(includeUnchanged && { rows }) };
}

export function comparisonView(state, detailed = false) {
  if (!state?.comparison) return null;
  const { sourceId, targetId = null, current } = state.comparison;
  const checkpoint = state.checkpoints.find(item => item.id === sourceId);
  const target = state.checkpoints.find(item => item.id === targetId);
  const baseline = checkpoint?.snapshot ?? state.initial;
  const { changes, ...view } = compareForms(baseline, target?.snapshot ?? current, detailed);
  const identity = { sourceId, targetId, id: state.comparison.id };
  return detailed
    ? { ...identity, ...view, changeCount: changes.length, baselineName: checkpoint?.name ?? "Initial snapshot",
      baselineAt: checkpoint?.createdAt ?? state.initialAt,
      targetName: target?.name ?? "Current form", targetAt: target?.createdAt ?? state.comparison.createdAt }
    : { ...identity, ...view, changes };
}

export async function getDetailedComparison(tabId, documentId, sendPage, expectedId) {
  const state = await getFormSession(tabId, documentId);
  if (!state?.comparison || (expectedId !== undefined && state.comparison.id !== expectedId)) return null;
  const forms = await listForms(sendPage);
  if (!forms) return undefined;
  const form = forms.find(item => item.id === state.formId);
  if (!form) {
    await removeFormSession(tabId);
    return null;
  }
  return { state, formLabel: form.label };
}

export async function listForms(sendPage) {
  const reply = await sendPage({ type: "list-forms" });
  if (reply?.status !== "ok" || !Array.isArray(reply.forms)) return null;
  return reply.forms.filter(form => isFormId(form?.id) && typeof form.label === "string" && form.label.length <= 120);
}

export async function readFormDifferences(page, tabId, sendPage) {
  const forms = page && await listForms(sendPage);
  if (!forms) return { documentId: null, forms: [], session: null };
  let state = await getFormSession(tabId, page.documentId);
  if (state && !forms.some(form => form.id === state.formId)) {
    await removeFormSession(tabId);
    state = null;
  }
  return {
    documentId: page.documentId, forms,
    session: state ? {
      formId: state.formId, fieldCount: state.initial.fields.length, skipped: state.initial.skipped,
      checkpoints: state.checkpoints.map(({ id, name, createdAt }) => ({ id, name, createdAt })),
      comparison: comparisonView(state)
    } : null
  };
}

export async function updateFormDifferences(page, message, sendPage, getExclusions) {
  const { action, tabId, documentId, formId, checkpointId, targetId = null, fieldId } = message;
  if (!page || page.documentId !== documentId || !isFormId(formId)) return "form-unavailable";
  const existing = await getFormSession(tabId, documentId);
  const state = existing?.formId === formId ? existing : null;
  if (action === "reset" && state) {
    await removeFormSession(tabId);
    return "ok";
  }
  if (!["initial", "checkpoint", "compare", "delete", "navigate"].includes(action)) return "invalid";
  if (action !== "initial" && !state) return "needs-snapshot";
  if (action === "initial" && state) return "snapshot-exists";
  const checkpoint = state?.checkpoints.find(item => item.id === checkpointId);

  if (action === "delete") {
    if (!checkpoint) return "missing-checkpoint";
    state.checkpoints = state.checkpoints.filter(item => item.id !== checkpointId);
    if (state.comparison?.sourceId === checkpointId || state.comparison?.targetId === checkpointId) state.comparison = null;
    await setFormSession(tabId, state);
    return "ok";
  }
  const name = action === "checkpoint" ? referenceName(message.name) : null;
  if (action === "checkpoint") {
    if (!name) return "invalid-name";
    if (state.checkpoints.length >= CHECKPOINT_LIMIT) return "checkpoint-limit";
    if (state.checkpoints.some(item => item.name.toLowerCase() === name.toLowerCase())) return "duplicate-name";
  }
  if (action === "compare" && checkpointId !== null && !checkpoint) return "missing-checkpoint";
  if (action === "compare" && targetId !== null) {
    if (checkpointId === targetId) return "same-checkpoint";
    if (!state.checkpoints.some(item => item.id === targetId)) return "missing-checkpoint";
    const forms = await listForms(sendPage);
    if (!forms) return "error";
    if (!forms.some(item => item.id === formId)) {
      await removeFormSession(tabId);
      return "form-unavailable";
    }
    state.comparison = { sourceId: checkpointId, targetId, id: crypto.randomUUID(), createdAt: Date.now() };
    await setFormSession(tabId, state);
    return "ok";
  }
  if (action === "navigate" && (state.comparison?.targetId != null || state.comparison?.id !== message.comparisonId
    || !comparisonView(state)?.changes.some(item => item.id === fieldId))) return "field-unavailable";

  const exclusions = await getExclusions();
  const reply = await sendPage({
    type: action === "navigate" ? "go-to-form-field" : "read-form", formId, fieldId, exclusions
  });
  if (reply?.status === "form-unavailable") {
    if (state) await removeFormSession(tabId);
    return "form-unavailable";
  }
  if (action === "navigate") return reply?.status === "ok" ? "ok" : "field-unavailable";
  if (reply?.status !== "ok" || !validFormSnapshot(reply.snapshot)) return "error";
  if (action !== "compare" && !reply.snapshot.fields.length) return "empty-form";
  if (action === "initial") {
    await setFormSession(tabId, {
      documentId, formId, initial: reply.snapshot, initialAt: Date.now(), checkpoints: [], comparison: null
    });
  } else {
    if (action === "checkpoint") state.checkpoints.push({
      id: crypto.randomUUID(), name, createdAt: Date.now(), snapshot: reply.snapshot
    });
    else state.comparison = { sourceId: checkpointId, current: reply.snapshot, id: crypto.randomUUID(), createdAt: Date.now() };
    await setFormSession(tabId, state);
  }
  return "ok";
}

const messages = {
  "comparison-unavailable": "This comparison is no longer available. Compare the form again.",
  "form-unavailable": "This form is no longer available. Find forms again.",
  "field-unavailable": "This field is unavailable. Compare again to refresh the results.",
  "needs-snapshot": "Capture an initial snapshot first.",
  "snapshot-exists": "Reset this session before capturing another initial snapshot.",
  "missing-checkpoint": "That checkpoint is no longer available.",
  "same-checkpoint": "Choose two different snapshots to compare.",
  "invalid-name": "Enter a checkpoint name of 1 to 100 characters.",
  "checkpoint-limit": "This form has reached its checkpoint limit.",
  "duplicate-name": "A checkpoint already uses that name.",
  "empty-form": "No eligible field values could be captured."
};

export function displayValue(value) {
  if (typeof value === "boolean") return value ? "Checked" : "Unchecked";
  if (Array.isArray(value)) return value.length ? value.map(({ label, value: code }) =>
    label && label !== code ? `${label} (${code || "empty value"})` : (code || "(empty value)")).join("\n") : "(none)";
  return value === "" ? "(empty)" : value;
}

export async function formCopy(message, sendPage, getExclusions) {
  const { formId } = message;
  if (!isFormId(formId)) return { status: "form-unavailable" };
  const exclusions = await getExclusions();
  const rules = JSON.stringify(exclusions);
  if (message.type === "check-form-copy") {
    if (message.rules !== rules) return { status: "copy-rules-changed" };
    const forms = await listForms(sendPage);
    return { status: forms?.some(item => item.id === formId) ? "ok" : "form-unavailable" };
  }
  const reply = await sendPage({ type: "read-form", formId, exclusions, copy: true });
  if (reply?.status === "form-unavailable") return { status: reply.status };
  if (reply?.status !== "ok" || !validFormSnapshot(reply.snapshot)
    || typeof reply.label !== "string" || !reply.label || reply.label.length > 120) return { status: "error" };
  const { fields, skipped } = reply.snapshot;
  if (!fields.length) return { status: "empty-form", skipped };
  const capturedAt = new Date();
  const heading = label => label.replace(/[\s\p{Cc}\p{Cf}]+/gu, " ").trim();
  const indent = value => "  " + value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u0084\u0086-\u009f\u202a-\u202e\u2066-\u2069]/g, "�")
    .replace(/\r\n|[\n\r\u0085\u2028\u2029]/g, "\n  ");
  const lines = ["Pre-submission copy", `Captured ${capturedAt.toISOString()}`, `Form — ${heading(reply.label)}`];
  if (skipped) lines.push(`Skipped ${skipped} unreadable, oversized, or over-limit fields.`);
  for (const { label, value } of fields) lines.push("", heading(label), indent(displayValue(value)));
  const filename = `form-helper-pre-submission-${capturedAt.toISOString().replace(/[:.]/g, "-")}.txt`;
  return { status: "ok", text: lines.join("\n") + "\n", filename, rules };
}

export function setupFormDifferences(send, context) {
  const controls = document.querySelector("#form-controls");
  const find = document.querySelector("#form-find");
  const form = document.querySelector("#form-target");
  const initial = document.querySelector("#form-initial");
  const reset = document.querySelector("#form-reset");
  const checkpointForm = document.querySelector("#form-checkpoint");
  const checkpointName = document.querySelector("#form-checkpoint-name");
  const baseline = document.querySelector("#form-baseline");
  const targetSelect = document.querySelector("#form-comparison-target");
  const remove = document.querySelector("#form-delete");
  const compare = document.querySelector("#form-compare");
  const openDetailed = document.querySelector("#form-open-detailed");
  const summary = document.querySelector("#form-summary");
  const counts = document.querySelector("#form-counts");
  const results = document.querySelector("#form-results");
  const status = document.querySelector("#form-status");
  const saveCopy = document.querySelector("#form-save-copy");
  const copyPreview = document.querySelector("#form-copy-preview");
  const copyText = document.querySelector("#form-copy-text");
  const copyDownload = document.querySelector("#form-copy-download");
  const copyCancel = document.querySelector("#form-copy-cancel");
  let view = null;
  let selected = "";
  let source = "";
  let target = "";
  let open = false;
  let version = 0;
  let busy = false;
  let copyRequest = 0;
  let copyDraft;

  function clearCopy(restoreFocus = false) {
    copyRequest++;
    copyDraft = undefined;
    copyPreview.hidden = true;
    copyText.textContent = "";
    copyDownload.disabled = false;
    if (restoreFocus) saveCopy.focus();
  }

  function option(value, label) {
    const item = document.createElement("option");
    item.value = value;
    item.textContent = label;
    return item;
  }

  function addValue(row, label, value) {
    const cell = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = label;
    const text = document.createElement("div");
    text.textContent = displayValue(value);
    cell.append(title, text);
    row.append(cell);
  }

  function selectedComparison() {
    const session = view?.session;
    const comparison = session?.formId === selected ? session.comparison : null;
    return comparison && (comparison.sourceId ?? "") === source && (comparison.targetId ?? "") === target
      ? comparison : null;
  }

  function render() {
    const session = view?.session?.formId === selected ? view.session : null;
    const forms = view?.forms ?? [];
    find.disabled = !view?.documentId;
    form.disabled = !forms.length;
    form.replaceChildren(option("", "Choose a form"), ...forms.map(item => option(item.id, item.label)));
    form.value = selected;
    saveCopy.disabled = !selected || !view?.documentId;
    initial.disabled = !selected || !!session;
    reset.disabled = !session;
    checkpointForm.hidden = !session;
    baseline.disabled = targetSelect.disabled = !session;
    const checkpoints = session?.checkpoints ?? [];
    if (!checkpoints.some(item => item.id === source)) source = "";
    if (!checkpoints.some(item => item.id === target)) target = "";
    const checkpointOptions = () => checkpoints.map(item =>
      option(item.id, `${item.name} (${new Date(item.createdAt).toLocaleString()})`));
    baseline.replaceChildren(option("", "Initial snapshot"), ...checkpointOptions());
    targetSelect.replaceChildren(option("", "Current form"), ...checkpointOptions());
    baseline.value = source;
    targetSelect.value = target;
    const sameCheckpoint = !!source && source === target;
    compare.disabled = !session || sameCheckpoint;
    compare.textContent = target ? "Compare snapshots" : "Compare current form";
    remove.disabled = !source;
    summary.textContent = !view?.documentId ? "Connect to a page to capture a form."
      : !forms.length ? "No standard HTML forms found. Use Find forms to check again."
      : !selected ? "Choose the form you want to check."
      : session ? `Initial snapshot captured ${session.fieldCount} fields.${session.skipped ? ` Skipped ${session.skipped} unreadable or oversized fields.` : ""}`
      : view?.session ? "Capturing this form replaces the other form’s session on this page."
      : "Capture an initial snapshot to start.";

    const current = selectedComparison();
    openDetailed.disabled = !current;
    results.replaceChildren();
    counts.textContent = sameCheckpoint ? messages["same-checkpoint"] : "";
    if (!current) return;
    const { changes, unavailable, previousSkipped, currentSkipped } = current;
    const skipped = target ? `${previousSkipped} from, ${currentSkipped} to`
      : `${previousSkipped} previous, ${currentSkipped} current`;
    counts.textContent = `${changes.length} changed ${changes.length === 1 ? "field" : "fields"}`
      + (unavailable.length ? ` · ${unavailable.length} not compared` : "")
      + (previousSkipped || currentSkipped ? ` · Skipped during capture: ${skipped}` : "");
    for (const change of changes) {
      const item = document.createElement("li");
      const label = document.createElement("strong");
      label.textContent = `${change.label} · ${change.status}`;
      const values = document.createElement("div");
      values.className = "form-comparison-values";
      addValue(values, target ? "From" : "Previous", change.before);
      addValue(values, target ? "To" : "Current", change.after);
      item.append(label, values);
      if (!target) {
        const navigate = document.createElement("button");
        navigate.type = "button";
        navigate.textContent = "Locate Field";
        navigate.addEventListener("click", () => update("navigate", { fieldId: change.id, comparisonId: current.id }));
        item.append(navigate);
      }
      results.append(item);
    }
    for (const entry of unavailable) {
      const item = document.createElement("li");
      item.textContent = `${entry.label} · ${entry.reason}`;
      results.append(item);
    }
  }

  function clearPage() {
    version++;
    clearCopy();
    view = null;
    selected = source = target = "";
    checkpointName.value = "";
    status.textContent = "";
    render();
  }

  async function refresh() {
    if (!open) return;
    const request = ++version;
    const reply = await send({ type: "form-difference-read", ...context() });
    if (request !== version) return;
    if (reply.status !== "ok") {
      clearPage();
      status.textContent = "Could not load the form session.";
      return;
    }
    if (view?.documentId !== reply.documentId || view?.recordId !== reply.recordId
      || !reply.forms.some(item => item.id === selected)) clearCopy();
    view = reply;
    if (!reply.forms.some(item => item.id === selected)) {
      selected = reply.session?.formId ?? (reply.forms.length === 1 ? reply.forms[0].id : "");
      source = reply.session?.comparison?.sourceId ?? "";
      target = reply.session?.comparison?.targetId ?? "";
    }
    render();
  }

  async function update(action, details = {}) {
    if (busy || !view?.documentId || !selected) return false;
    const documentId = view.documentId;
    busy = controls.disabled = true;
    const reply = await send({ type: "form-difference-update", ...context(), documentId, formId: selected,
      recordId: view.recordId, action, ...details });
    busy = controls.disabled = false;
    if (view?.documentId !== documentId) return false;
    status.textContent = reply.status === "ok" ? "" : (messages[reply.status] ?? "Could not update the form session.");
    if (reply.status !== "ok") refresh();
    return reply.status === "ok";
  }

  find.addEventListener("click", refresh);
  form.addEventListener("change", () => {
    clearCopy();
    selected = form.value;
    source = target = "";
    checkpointName.value = "";
    status.textContent = "";
    render();
  });
  initial.addEventListener("click", () => update("initial"));
  reset.addEventListener("click", () => {
    clearCopy();
    update("reset");
  });
  checkpointForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (await update("checkpoint", { name: checkpointName.value })) checkpointName.value = "";
  });
  baseline.addEventListener("change", () => { source = baseline.value; render(); });
  targetSelect.addEventListener("change", () => { target = targetSelect.value; render(); });
  remove.addEventListener("click", () => update("delete", { checkpointId: source }));
  compare.addEventListener("click", () => update("compare", { checkpointId: source || null, targetId: target || null }));
  openDetailed.addEventListener("click", () => {
    const comparison = selectedComparison();
    if (comparison) update("open-detailed", { checkpointId: source || null, targetId: target || null, comparisonId: comparison.id });
  });
  saveCopy.addEventListener("click", async () => {
    if (!view?.documentId || !selected) return;
    clearCopy();
    const request = copyRequest;
    const sourceForm = { ...context(), documentId: view.documentId, formId: selected, recordId: view.recordId };
    status.textContent = "";
    const reply = await send({ type: "capture-form-copy", ...sourceForm });
    if (request !== copyRequest) return;
    if (reply.status !== "ok") {
      status.textContent = reply.skipped
        ? `No eligible values captured. Skipped ${reply.skipped} unreadable, oversized, or over-limit fields.`
        : messages[reply.status] ?? "Could not capture a form copy.";
      return;
    }
    copyDraft = { ...sourceForm, rules: reply.rules, filename: reply.filename, text: reply.text };
    copyText.textContent = reply.text;
    copyPreview.hidden = false;
    copyDownload.focus();
  });
  copyCancel.addEventListener("click", () => clearCopy(true));
  copyDownload.addEventListener("click", async () => {
    if (!copyDraft) return;
    const { text, filename, ...sourceForm } = copyDraft;
    const request = copyRequest;
    copyDownload.disabled = true;
    const reply = await send({ type: "check-form-copy", ...sourceForm });
    if (request !== copyRequest) return;
    clearCopy(true);
    if (reply.status !== "ok") {
      status.textContent = "The form or privacy settings changed. Capture a fresh copy.";
      return;
    }
    try {
      const link = document.createElement("a");
      link.download = filename;
      link.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
      const url = link.href;
      // Chrome reads the Blob after click dispatch.
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      link.click();
    } catch {
      status.textContent = "Could not start the download. Capture the form and try again.";
    }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (!open) return;
    if (area === "local" && Object.hasOwn(changes, EXCLUSIONS_KEY)) clearCopy();
    if (area !== "session") return;
    const tabId = context().tabId;
    const page = changes[PAGE_PREFIX + tabId];
    const pageChanged = page?.oldValue?.documentId !== page?.newValue?.documentId;
    const record = changes[RECORD_PREFIX + tabId];
    const recordChanged = record?.oldValue?.id !== record?.newValue?.id;
    if (pageChanged || recordChanged) clearCopy();
    if (Object.hasOwn(changes, FORM_PREFIX + tabId) || pageChanged || recordChanged) refresh();
  });
  function setOpen(value) {
    if (open === value) return;
    open = value;
    if (open) refresh();
    else clearPage();
  }
  return { clearPage, refresh, setOpen };
}

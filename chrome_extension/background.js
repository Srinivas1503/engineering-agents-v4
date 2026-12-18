import {
  CALCULATOR_LIMIT, DETAIL_PREFIX, PAGE_PREFIX, PANEL_SECTION_KEY, RECORD_PREFIX, REFERENCE_TEXT_LIMIT, clearData, getCalculatorEntries, getExclusions, getPage, getPanelChoices,
  getConnectedDocuments, getQuickActions, getReferenceTemplates, getTheme, isComparisonId, isFormId, parseExclusions, prepareLocalStorage,
  getRecord, getReferenceState, referenceText, removeFormSession, removePage, resetPageResults, startRecord,
  saveExclusions, savePanelChoice, saveQuickActions, saveTheme, setCalculatorEntries, setFormSession, setPage, withoutReferenceDraft
} from "./storage.js";
import { MAX_NUMBER_TEXT, capturedNumbers, parseNumber } from "./features/calculator.js";
import { getReferenceCaptureTarget, getReferenceView, updateReferences } from "./features/references.js";
import { updateReferenceTemplates } from "./features/reference-templates.js";
import { addVerification, getVerificationView, updateVerification } from "./features/verification.js";
import { handleFieldMapping } from "./features/field-mapping.js";
import { handleReferenceImport } from "./features/reference-import.js";
import { comparisonView, formCopy, getDetailedComparison, readFormDifferences, updateFormDifferences } from "./features/form-differences.js";

const CALCULATOR_MENU = "add-to-calculator";
const REFERENCE_MENU = "save-reference";
const VERIFY_MENU = "verify-reference";
const selectionActions = new Set([CALCULATOR_MENU, REFERENCE_MENU, VERIFY_MENU]);
const panelUrl = chrome.runtime.getURL("sidepanel.html");
const comparisonUrl = chrome.runtime.getURL("comparison.html");
const PAGE_REPLY_LIMIT = 3000;
let pending = prepareLocalStorage().catch(() => {});
let selection;

// Serialize short worker operations. The records themselves live in Chrome storage.
function enqueue(operation) {
  const result = pending.then(operation);
  pending = result.catch(() => {});
  return result;
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  chrome.contextMenus.removeAll(() => {
    if (chrome.runtime.lastError) return;
    for (const [id, title] of [
      [CALCULATOR_MENU, "Add to Calculator"], [REFERENCE_MENU, "Save as Reference Value"],
      [VERIFY_MENU, "Verify Against Reference"]
    ]) {
      chrome.contextMenus.create({
        id, title,
        contexts: ["selection"],
        documentUrlPatterns: ["http://*/*", "https://*/*", "file:///*"]
      }, () => { void chrome.runtime.lastError; });
    }
  });
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type === "quick-action") {
    if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !Number.isInteger(sender.tab?.id) || sender.tab.id < 0
      || typeof sender.documentId !== "string" || !sender.documentId || typeof sender.url !== "string"
      || !Number.isSafeInteger(message.id) || message.id < 1
      || !(selectionActions.has(message.action) || message.action === "copy")) return;
    enqueue(() => handleQuickAction(message, sender)).then(respond, () => respond({ status: "error" }));
    return true;
  }
  if (["comparison-read", "comparison-locate"].includes(message?.type) && sender.id === chrome.runtime.id && sender.frameId === 0
    && Number.isInteger(sender.tab?.id) && isComparisonId(message.id)
    && (sender.url === comparisonUrl || sender.url === comparisonUrl + "#" + message.id)) {
    enqueue(() => readDetailedComparison(sender.tab.id, message.id, message)).then(respond, () => respond({ status: "error" }));
    return true;
  }
  if (sender.id !== chrome.runtime.id || sender.url !== panelUrl || sender.tab) return;
  if (!message || typeof message.type !== "string") return;

  enqueue(() => handlePanelMessage(message, sender)).then(respond, () => respond({ status: "error" }));
  return true;
});

async function handlePanelMessage(message, sender) {
  switch (message.type) {
    case "read-theme":
      return { status: "ok", theme: await getTheme() };
    case "save-theme":
      return { status: await saveTheme(message.theme) ? "ok" : "invalid" };
    case "read-quick-actions":
      return { status: "ok", enabled: await getQuickActions() };
    case "save-quick-actions":
      if (!await saveQuickActions(message.enabled)) return { status: "invalid" };
      await refreshQuickActions();
      return { status: "ok" };
    case "read-panel-choices":
      return { status: "ok", ...await getPanelChoices() };
    case "save-panel-choice": {
      const saved = await savePanelChoice(message.key, message.value);
      if (saved && message.key === PANEL_SECTION_KEY && selection
        && (!selection.ownerDocument || selection.ownerDocument === sender.documentId)) {
        finishSelection(selection, { status: "cancelled" });
      }
      return { status: saved ? "ok" : "invalid" };
    }
    case "read-exclusions":
      return { status: "ok", exclusions: await getExclusions() };
    case "save-exclusions": {
      const exclusions = parseExclusions(message.text);
      if (!exclusions) return { status: "invalid" };
      await prepareLocalStorage();
      const current = await getExclusions().catch(() => null);
      if (!current || current.length !== exclusions.length || exclusions.some(id => !current.includes(id))) {
        if (selection) finishSelection(selection, { status: "cancelled" });
        await resetPageResults();
      } else if (exclusions.every((id, index) => id === current[index])) {
        return { status: "ok", exclusions };
      }
      await saveExclusions(exclusions);
      await refreshQuickActions();
      return { status: "ok", exclusions };
    }
    case "clear-data":
      if (selection) finishSelection(selection, { status: "cancelled" });
      await clearData((tabId, documentId) => sendToPage(tabId, documentId, { type: "disconnect" }));
      return { status: "ok" };
    case "calculator-update":
      return { status: await updateCalculator(message) };
    case "references-read": {
      const view = await getReferenceView();
      const page = await getConnectedPage(message, true);
      return { status: "ok", ...view, draft: page?.referenceDraft ?? null };
    }
    case "reference-templates-read":
      return { status: "ok", templates: await getReferenceTemplates() };
    case "reference-templates-update":
      return updateReferenceTemplates(message);
    case "references-update": {
      const status = await handleReferenceUpdate(message);
      const request = selection;
      if ((request?.reference || request?.mapping) && !await referenceTargetIsCurrent(request).catch(() => false)) {
        finishSelection(request, { status: "cancelled" });
      }
      return { status };
    }
    case "verification-read":
      return { status: "ok", ...await getVerificationView(await getConnectedPage(message)) };
    case "verification-update": {
      const page = await getConnectedPage(message);
      if (page && message.action === "compare" && (await recordStatus(message.tabId)).needsProfile) {
        return { status: "confirm-profile" };
      }
      return { status: await updateVerification(page, message) };
    }
    case "verification-mapping": {
      const page = await getConnectedPage(message);
      const record = page && await getRecord(message.tabId);
      if (record && message.action !== "forms" && message.recordId !== record.id) return { status: "target-changed" };
      if ((message.action === "structure" || message.suggestionScope !== undefined)
        && (record?.id ?? null) !== (message.recordId ?? null)) return { status: "target-changed" };
      if (page && ["verify-all", "verify-field"].includes(message.action)
        && (await recordStatus(message.tabId)).needsProfile) return { status: "confirm-profile" };
      const sendPage = request => sendToPage(message.tabId, page.documentId, request);
      const reply = await handleFieldMapping(page, message, sendPage, getExclusions);
      return record ? { ...reply, recordId: record.id } : reply;
    }
    case "reference-import": {
      const page = await getConnectedPage(message);
      if (!page) return { status: "disconnected" };
      const { documentId } = page;
      const { tabId } = message;
      const recordId = (await getRecord(tabId))?.id ?? null;
      if (message.action !== "forms" && message.recordId !== recordId) return { status: "target-changed" };
      const reply = await handleReferenceImport(page, message, request => sendToPage(tabId, documentId, request), getExclusions,
        async () => (await getConnectedPage(message))?.documentId === documentId
          && ((await getRecord(tabId))?.id ?? null) === recordId);
      return { ...reply, recordId };
    }
    case "capture-form-copy":
    case "check-form-copy": {
      const page = await getConnectedPage(message);
      if (!page || page.documentId !== message.documentId) return { status: "form-unavailable" };
      const record = await getRecord(message.tabId);
      if (record?.id !== message.recordId) return { status: "form-unavailable" };
      return formCopy(message, request => sendToPage(message.tabId, page.documentId, request), getExclusions);
    }
    case "form-difference-read":
    case "form-difference-update": {
      const page = await getConnectedPage(message);
      const sendPage = request => sendToPage(message.tabId, page.documentId, request);
      if (message.type === "form-difference-read") {
        const record = page && await getRecord(message.tabId);
        return { status: "ok", ...await readFormDifferences(page, message.tabId, sendPage), ...(record && { recordId: record.id }) };
      }
      const record = page && await getRecord(message.tabId);
      if (record && message.recordId !== record.id) return { status: "form-unavailable" };
      if (message.action === "open-detailed") return { status: await openDetailedComparison(page, message, sendPage) };
      return { status: await updateFormDifferences(page, message, sendPage, getExclusions) };
    }
    case "page-status":
    case "connect-page": {
      if (!Number.isInteger(message.windowId) || message.windowId < 0) return { status: "invalid" };
      const [tab] = await chrome.tabs.query({ active: true, windowId: message.windowId });
      if (!Number.isInteger(tab?.id)) return { status: "unavailable" };
      if (message.type === "connect-page") {
        if (message.tabId !== tab.id) return { status: "disconnected" };
        cancelTabSelection(tab.id);
        return connectPage(tab);
      }
      const page = tab.id === message.tabId ? await readConnectedPage(tab.id) : null;
      return page ? { status: "connected", documentId: page.documentId, result: page.result,
        ...await recordStatus(tab.id) } : { status: "disconnected" };
    }
    case "new-record":
    case "confirm-record-profile":
      return changeRecord(message);
    default:
      return { status: "invalid" };
  }
}

async function recordStatus(tabId) {
  const record = await getRecord(tabId);
  if (!record) return {};
  const { activeId, profiles } = await getReferenceState();
  const profile = profiles.find(item => item.id === activeId);
  return { recordId: record.id, needsProfile: !profile || record.profileId !== profile.id,
    profile: profile ? { id: profile.id, name: profile.name } : null };
}

async function changeRecord(message) {
  const { tabId, documentId, recordId } = message;
  const page = await getConnectedPage(message);
  const record = page && await getRecord(tabId);
  if (!page || page.documentId !== documentId || (record?.id ?? null) !== recordId) return { status: "unavailable" };
  if (message.type === "confirm-record-profile") {
    const { activeId } = await getReferenceState();
    if (!record || !activeId || activeId !== message.profileId) return { status: "confirm-profile" };
    await chrome.storage.session.set({
      [RECORD_PREFIX + tabId]: { ...record, profileId: activeId },
      ...(page.result === "confirm-profile" && { [PAGE_PREFIX + tabId]: { ...page, result: null } })
    });
  } else {
    if (message.confirmed !== true) return { status: "invalid" };
    const reply = await sendToPage(tabId, documentId, { type: "reset-record" });
    if (reply?.status !== "connected") return { status: "unavailable" };
    await startRecord(tabId, page);
    cancelTabSelection(tabId);
  }
  return { status: "ok" };
}

async function openDetailedComparison(page, message, sendPage) {
  if (!page || page.documentId !== message.documentId) return "form-unavailable";
  const detail = await getDetailedComparison(message.tabId, page.documentId, sendPage);
  if (!detail || detail.state.formId !== message.formId
    || (detail.state.comparison.targetId ?? null) !== (message.targetId ?? null)
    || detail.state.comparison.sourceId !== message.checkpointId || detail.state.comparison.id !== message.comparisonId) {
    return "comparison-unavailable";
  }
  // Comparisons recorded before this version can still be opened.
  const { state } = detail;
  if (!state.comparison.id) {
    state.comparison.id = crypto.randomUUID();
    await setFormSession(message.tabId, state);
  }
  const id = state.comparison.id;
  const tab = await chrome.tabs.create({ windowId: message.windowId, url: comparisonUrl + "#" + id });
  if (!Number.isInteger(tab.id)) return "comparison-unavailable";
  await chrome.storage.session.set({
    [DETAIL_PREFIX + tab.id]: { id, sourceTabId: message.tabId, documentId: page.documentId }
  });
  return "ok";
}

async function readDetailedComparison(tabId, id, message) {
  const key = DETAIL_PREFIX + tabId;
  const { [key]: binding } = await chrome.storage.session.get(key);
  if (binding?.id !== id || !Number.isInteger(binding.sourceTabId) || typeof binding.documentId !== "string") {
    return { status: "expired" };
  }
  const { sourceTabId, documentId } = binding;
  const page = await getPage(sourceTabId);
  const detail = page?.documentId === documentId
    && await getDetailedComparison(sourceTabId, documentId, request => sendToPage(sourceTabId, documentId, request), id);
  if (detail === undefined) return { status: "error" };
  if (!detail) {
    await chrome.storage.session.remove(key);
    return { status: "expired" };
  }
  const comparison = comparisonView(detail.state, true);
  if (message.type === "comparison-locate") {
    if (comparison.targetId !== null || !comparison.rows.some(row => row.id === message.fieldId)) {
      return { status: "field-unavailable" };
    }
    const reply = await sendToPage(sourceTabId, documentId, { type: "go-to-form-field",
      formId: detail.state.formId, fieldId: message.fieldId, exclusions: await getExclusions() });
    if (reply?.status !== "ok") return { status: "field-unavailable" };
    const source = await chrome.tabs.update(sourceTabId, { active: true });
    if (Number.isInteger(source?.windowId)) await chrome.windows.update(source.windowId, { focused: true });
    return { status: "ok" };
  }
  return { status: "ok", sourceTabId, formLabel: detail.formLabel, comparison };
}

function finishSelection(request, result) {
  if (!request || selection !== request) return;
  selection = undefined;
  clearTimeout(request.timer);
  if (request.confirmReference) request.owner.onMessage.removeListener(request.confirmReference);
  request.pagePort?.disconnect();
  if (result) {
    try { request.owner.postMessage(result); } catch { /* The panel already closed. */ }
  }
}

async function referenceTargetIsCurrent(request) {
  const { profileId, fieldId, profileName, fieldName, value } = request.reference ?? request.mapping;
  const current = await getReferenceCaptureTarget(profileId, fieldId);
  return current?.profileName === profileName && current.fieldName === fieldName && current.value === value;
}

async function previewReference(request, page, result) {
  const current = await referenceTargetIsCurrent(request);
  if (selection !== request) return;
  if (!current) {
    finishSelection(request, { status: "cancelled" });
    return;
  }
  const values = [...new Set(result.candidates.flatMap(candidate => {
    const value = candidate.kind === "text" ? candidate.text : candidate.value;
    if (typeof value === "boolean") return [String(value)];
    return (Array.isArray(value) ? value : [value]).map(referenceText).filter(text => text?.trim());
  }))];
  if (!values.length) {
    finishSelection(request, { status: "empty", limited: result.limited });
    return;
  }
  const visible = values.slice(0, 60);
  const pagePort = request.pagePort;
  request.pagePort = undefined;
  pagePort.disconnect();
  clearTimeout(request.timer);
  request.timer = setTimeout(() => finishSelection(request, { status: "cancelled" }), 60000);

  request.confirmReference = message => {
    request.owner.onMessage.removeListener(request.confirmReference);
    enqueue(async () => {
      if (selection !== request) return;
      if (message?.type !== "apply" || !Number.isInteger(message.index) || !Object.hasOwn(visible, message.index)
        || (request.reference.value !== "" && message.confirmed !== true)) {
        finishSelection(request, { status: "unavailable" });
        return;
      }
      const source = await getConnectedPage(request);
      const current = source?.documentId === page.documentId && await referenceTargetIsCurrent(request);
      if (selection !== request) return;
      if (!current) {
        finishSelection(request, { status: "cancelled" });
        return;
      }
      const { profileId, fieldId, fieldName } = request.reference;
      const status = await updateReferences({ action: "set-field", profileId, fieldId, name: fieldName,
        value: visible[message.index] }, undefined, () => selection === request);
      finishSelection(request, { status: status === "ok" ? "applied" : status });
    }).catch(() => finishSelection(request, { status: "unavailable" }));
  };
  request.owner.onMessage.addListener(request.confirmReference);
  request.owner.postMessage({ status: "preview", target: request.reference, values: visible,
    limited: result.limited || visible.length < values.length });
}

function cancelTabSelection(tabId) {
  if (selection?.tabId === tabId) finishSelection(selection, { status: "cancelled" });
}

function validatedSelection(result) {
  if (result?.status === "cancelled" || result?.status === "unavailable") return { status: result.status };
  if (!["captured", "empty"].includes(result?.status) || typeof result.limited !== "boolean"
    || !Array.isArray(result.candidates) || result.candidates.length > 60
    || (result.status === "captured") !== Boolean(result.candidates.length)) return { status: "unavailable" };
  const candidates = [];
  const validText = text => typeof text === "string" && referenceText(text) !== null;
  for (const candidate of result.candidates) {
    if (candidate?.kind === "text" && validText(candidate.text) && candidate.text.trim()) {
      candidates.push({ kind: "text", text: candidate.text });
    } else if (candidate?.kind === "field") {
      const { fieldType, value, hint } = candidate;
      const valid = ["select-one", "select-multiple", "radio"].includes(fieldType)
        ? Array.isArray(value) && value.length <= (fieldType === "select-multiple" ? 30 : 1) && value.every(validText)
        : fieldType === "checkbox" ? typeof value === "boolean"
          : ["text", "search", "email", "tel", "url", "number", "textarea"].includes(fieldType) && validText(value);
      if (!valid || (hint !== undefined && (typeof hint !== "string" || hint.length > 300))) {
        return { status: "unavailable" };
      }
      candidates.push({ kind: "field", fieldType, value, ...(hint && { hint }) });
    } else {
      return { status: "unavailable" };
    }
  }
  return JSON.stringify(candidates).length <= 40200
    ? { status: result.status, candidates, limited: result.limited } : { status: "unavailable" };
}

chrome.runtime.onConnect.addListener(owner => {
  const sender = owner.sender;
  if (owner.name !== "form-helper-selection" || sender?.id !== chrome.runtime.id
    || sender.url !== panelUrl || sender.tab) return;
  let request;
  function start(message) {
    owner.onMessage.removeListener(start);
    if (message?.type !== "start" || !Number.isInteger(message.tabId) || message.tabId < 0
      || !Number.isInteger(message.windowId) || message.windowId < 0
      || (message.feature !== undefined && !["calculator", "references", "mapping"].includes(message.feature)) || selection) {
      owner.postMessage({ status: selection ? "busy" : "unavailable" });
      return;
    }
    const calculator = message.feature === "calculator";
    const mapping = message.feature === "mapping";
    request = { owner, ownerDocument: sender.documentId, tabId: message.tabId, windowId: message.windowId };
    selection = request;
    request.timer = setTimeout(() => finishSelection(request, { status: "cancelled" }), 50000);
    enqueue(async () => {
      if (selection !== request) return;
      const page = await getConnectedPage(request);
      const exclusions = await getExclusions();
      if (message.feature === "references") {
        request.reference = await getReferenceCaptureTarget(message.profileId, message.fieldId);
      }
      if (mapping && page && page.documentId === message.documentId && isFormId(message.formId)) {
        request.mapping = await getReferenceCaptureTarget(message.profileId, message.fieldId);
      }
      if (selection !== request) return;
      if (!page || (message.feature === "references" && !request.reference) || (mapping && !request.mapping?.value.trim())) {
        finishSelection(request, { status: "unavailable" });
        return;
      }
      const pagePort = chrome.tabs.connect(request.tabId, { documentId: page.documentId, name: owner.name });
      request.pagePort = pagePort;
      function receive(result) {
        pagePort.onMessage.removeListener(receive);
        enqueue(async () => {
          if (selection !== request) return;
          const current = await getConnectedPage(request);
          if (selection !== request) return;
          if (current?.documentId !== page.documentId) {
            finishSelection(request, { status: "cancelled" });
            return;
          }
          if (mapping) {
            if (!await referenceTargetIsCurrent(request)) {
              finishSelection(request, { status: "cancelled" });
            } else if (result?.status === "captured" && typeof result.limited === "boolean" && Array.isArray(result.candidates)) {
              const [field] = result.candidates;
              if (result.limited || result.candidates.length !== 1) finishSelection(request, { status: "ambiguous" });
              else if (field?.kind === "mapping-field" && isFormId(field.id)
                && typeof field.label === "string" && field.label.length <= 120) {
                finishSelection(request, { status: "selected-field", fieldId: field.id, label: field.label });
              } else finishSelection(request, { status: "unavailable" });
            } else finishSelection(request, { status: ["empty", "cancelled"].includes(result?.status) ? result.status : "unavailable" });
            return;
          }
          const accepted = validatedSelection(result);
          if (request.reference && accepted.status === "captured") {
            await previewReference(request, page, accepted);
            return;
          }
          finishSelection(request, calculator && accepted.status === "captured"
            ? await addCapturedNumbers(accepted, request) : accepted);
        }).catch(() => finishSelection(request, { status: "unavailable" }));
      }
      pagePort.onMessage.addListener(receive);
      pagePort.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        if (request.pagePort === pagePort) finishSelection(request, { status: "cancelled" });
      });
      pagePort.postMessage({
        exclusions, ...(calculator && { includeFieldHint: true }),
        ...(request.reference && { preserveTextSpacing: true }),
        ...(mapping && { mappingFormId: message.formId })
      });
    }).catch(() => finishSelection(request, { status: "unavailable" }));
  }
  owner.onMessage.addListener(start);
  owner.onDisconnect.addListener(() => finishSelection(request));
});

async function getConnectedPage({ windowId, tabId }, requireDraft = false) {
  if (!Number.isInteger(windowId) || windowId < 0 || !Number.isInteger(tabId) || tabId < 0) return null;
  const [tab] = await chrome.tabs.query({ active: true, windowId });
  if (tab?.id !== tabId) return null;
  return readConnectedPage(tabId, requireDraft);
}

async function readConnectedPage(tabId, requireDraft = false) {
  const page = await getPage(tabId);
  if (!page || (requireDraft && !page.referenceDraft)) return null;
  const reply = await sendToPage(tabId, page.documentId, { type: "page-status" });
  if (reply?.status === "connected") return page;
  if (reply?.status === "timeout") throw new Error("Page did not respond");
  // A failed message alone cannot establish that the connected document is gone.
  if (reply?.status === "disconnected") await removePage(tabId);
  return null;
}

async function handleReferenceUpdate(message) {
  if (message.action !== "discard" && (message.action !== "set-field" || !Object.hasOwn(message, "draftId"))) {
    return updateReferences(message);
  }

  const page = await getConnectedPage(message, true);
  if (!page || page.referenceDraft.id !== message.draftId) return "missing-draft";
  if (message.action === "discard") {
    await setPage(message.tabId, withoutReferenceDraft(page));
    return "ok";
  }
  return updateReferences(message, {
    tabId: message.tabId, page, text: page.referenceDraft.text
  });
}

async function addCapturedNumbers({ candidates, limited }, request) {
  const numbers = capturedNumbers(candidates);
  if (!numbers.length) return { status: "empty", limited };
  const entries = await getCalculatorEntries();
  if (selection !== request) return { status: "cancelled" };
  const added = numbers.slice(0, CALCULATOR_LIMIT - entries.length);
  if (!added.length) return { status: "list-full" };
  entries.push(...added.map(number => ({ id: crypto.randomUUID(), ...number })));
  await setCalculatorEntries(entries);
  return { status: "added", added: added.length, limited: limited || added.length < numbers.length };
}

async function updateCalculator({ action, id, text, included }) {
  if (action === "clear") {
    await setCalculatorEntries([]);
    return "ok";
  }
  if (!["add", "edit", "remove", "include"].includes(action)) return "invalid";
  if (action !== "add" && typeof id !== "string") return "invalid";
  if (action === "include" && typeof included !== "boolean") return "invalid";

  const entries = await getCalculatorEntries();
  const index = entries.findIndex(entry => entry.id === id);
  if (action !== "add" && index === -1) return "missing-entry";
  if (action === "remove") {
    entries.splice(index, 1);
  } else if (action === "include") {
    entries[index] = { ...entries[index], included };
  } else {
    const parsed = parseNumber(text);
    if (parsed.error) return parsed.error;
    if (action === "add") {
      if (entries.length === CALCULATOR_LIMIT) return "list-full";
      entries.push({ id: crypto.randomUUID(), ...parsed });
    } else {
      entries[index] = { id, included: entries[index].included !== false, ...parsed };
    }
  }
  await setCalculatorEntries(entries);
  return "ok";
}

async function connectPage({ id: tabId, url }) {
  if (url && !/^(?:https?|file):\/\//i.test(url)) return { status: "unsupported-page" };

  let injection;
  try {
    [injection] = await chrome.scripting.executeScript({
      target: { tabId },
      files: ["content.js"]
    });
  } catch (error) {
    // Chrome may omit tab.url until access is granted. Use its error only to classify the failure.
    const reason = error?.message ?? "";
    if (/chrome(?:-extension|-untrusted)?:\/\/|devtools:\/\//i.test(reason)) {
      return { status: "unsupported-page" };
    }
    if (/^file:\/\//i.test(url ?? "") || /file:\/\/|file URLs?/i.test(reason)) {
      const allowed = await chrome.extension.isAllowedFileSchemeAccess().catch(() => null);
      return { status: allowed === false ? "file-access-disabled" : "file-access-unavailable" };
    }
    return { status: "tab-access-unavailable" };
  }
  if (injection?.frameId !== 0 || typeof injection.documentId !== "string" || !injection.documentId) {
    return { status: "connection-failed" };
  }

  const { documentId } = injection;
  const reply = await sendToPage(tabId, documentId, { type: "connect" });
  if (reply?.status !== "connected") return { status: "connection-failed" };
  const previous = await getPage(tabId);
  if (previous?.documentId !== documentId) await removeFormSession(tabId);
  await setPage(tabId, previous?.documentId === documentId ? withoutReferenceDraft(previous) : { documentId, result: null });
  const quickActions = await quickActionsSettings();
  if (quickActions) await sendToPage(tabId, documentId, { type: "quick-actions-settings", quickActions });
  return { status: "connected", result: null };
}

async function sendToPage(tabId, documentId, message) {
  let timer;
  try {
    // A suspended or stalled page must not hold the worker's shared queue.
    const request = message.type === "disconnect" ? message : { ...message, expiresAt: Date.now() + PAGE_REPLY_LIMIT };
    return await Promise.race([
      chrome.tabs.sendMessage(tabId, request, { documentId }),
      new Promise(resolve => { timer = setTimeout(() => resolve({ status: "timeout" }), PAGE_REPLY_LIMIT); })
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function quickActionsSettings() {
  try {
    return await getQuickActions() ? await getExclusions() : null;
  } catch {
    return null;
  }
}

async function refreshQuickActions() {
  const quickActions = await quickActionsSettings();
  const documents = await getConnectedDocuments();
  await Promise.all(documents.map(({ tabId, documentId }) =>
    sendToPage(tabId, documentId, { type: "quick-actions-settings", quickActions })));
}

function selectionLimit(action) {
  return action === CALCULATOR_MENU ? MAX_NUMBER_TEXT : REFERENCE_TEXT_LIMIT;
}

async function handleQuickAction({ id, action }, sender) {
  const tabId = sender.tab.id;
  const page = await getPage(tabId);
  if (page?.documentId !== sender.documentId || !await getQuickActions()) return { status: "unavailable" };
  if (action === VERIFY_MENU && await requireRecordProfile(page, tabId)) return { status: "confirm-profile" };
  const exclusions = await getExclusions().catch(() => null);
  const reply = await sendToPage(tabId, page.documentId, {
    type: "read-quick-action", id, action, pageUrl: sender.url, exclusions,
    maxLength: selectionLimit(action), includeHints: action === VERIFY_MENU
  });
  if (action !== "copy") {
    await applyCapturedSelection(page, tabId, action, reply);
  } else {
    const result = reply?.status === "copied" ? "quick-copied"
      : reply?.result === "excluded" ? "excluded" : "quick-copy-unavailable";
    if (result !== page.result) await setPage(tabId, { ...page, result });
  }
  return { status: "ok" };
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const action = info.menuItemId;
  if (!selectionActions.has(action) || !Number.isInteger(tab?.id)) return;
  const tabId = tab.id;
  const mainFrame = info.frameId === 0 || (info.frameId === undefined && info.frameUrl === undefined);
  const pageUrl = mainFrame && typeof info.pageUrl === "string" ? info.pageUrl : null;
  enqueue(async () => {
    const page = await getPage(tabId);
    if (!page) return;
    const blocked = action === VERIFY_MENU && await requireRecordProfile(page, tabId);
    // An invalid source or unreadable rules still consume the pending gesture.
    const exclusions = !blocked && pageUrl ? await getExclusions().catch(() => null) : null;
    const reply = await sendToPage(tabId, page.documentId, {
      type: "read-selection", pageUrl, exclusions, maxLength: selectionLimit(action), includeHints: action === VERIFY_MENU
    });
    if (!blocked) await applyCapturedSelection(page, tabId, action, reply, info);
  }).catch(() => {});
});

async function requireRecordProfile(page, tabId) {
  if (!(await recordStatus(tabId)).needsProfile) return false;
  if (page.result !== "confirm-profile") await setPage(tabId, { ...page, result: "confirm-profile" });
  return true;
}

async function applyCapturedSelection(page, tabId, action, reply, menuInfo) {
  const reference = action === REFERENCE_MENU;
  const verify = action === VERIFY_MENU;
  const maxLength = selectionLimit(action);
  let result = reply?.result === "excluded" ? "excluded" : "unknown";
  if (reply?.result === "page-text" || reply?.result === "field") {
    const text = reply.text;
    if (typeof text !== "string" || text.length > maxLength) {
      result = reference ? "reference-invalid" : verify ? "verification-invalid" : "calculator-invalid";
    } else if (menuInfo && !matchesSelection(text, menuInfo, maxLength)) {
      result = "unknown";
    } else if (reference) {
      const value = referenceText(text);
      if (!value?.trim()) result = "reference-invalid";
      else {
        await setPage(tabId, { ...page, result: "reference-staged", referenceDraft: { id: crypto.randomUUID(), text: value } });
        return;
      }
    } else if (verify) {
      const checked = await addVerification(page, text, reply.hints).catch(() => ({ result: "verification-error" }));
      await setPage(tabId, { ...page, ...checked });
      return;
    } else {
      result = await captureNumber(text);
    }
  }
  if (result !== page.result) await setPage(tabId, { ...page, result });
}

function matchesSelection(text, info, limit) {
  // The browser payload only corroborates an already eligible DOM selection.
  const selected = info.selectionText;
  return typeof selected === "string" && selected.length <= limit && text.trim() === selected.trim();
}

async function captureNumber(text) {
  const result = await updateCalculator({ action: "add", text }).catch(() => "error");
  if (result === "ok") return "calculator-added";
  if (result === "list-full") return "calculator-full";
  if (result === "out-of-range") return "calculator-range";
  return result === "error" ? "calculator-error" : "calculator-invalid";
}

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === "loading" || change.url !== undefined) {
    cancelTabSelection(tabId);
    enqueue(async () => {
      if (change.url !== undefined) {
        const key = DETAIL_PREFIX + tabId;
        const { [key]: binding } = await chrome.storage.session.get(key);
        if (binding && change.url !== comparisonUrl + "#" + binding.id) await chrome.storage.session.remove(key);
      }
      const page = await getPage(tabId);
      if (!page) return;
      await sendToPage(tabId, page.documentId, { type: "disconnect" });
      await removePage(tabId);
    }).catch(() => {});
  }
});

function forgetPage(tabId, replacementTabId) {
  cancelTabSelection(tabId);
  enqueue(async () => {
    if (Number.isInteger(replacementTabId)) {
      const record = await getRecord(tabId);
      if (record && !await getRecord(replacementTabId)) {
        await chrome.storage.session.set({ [RECORD_PREFIX + replacementTabId]: record });
      }
    }
    await removePage(tabId);
    await chrome.storage.session.remove([DETAIL_PREFIX + tabId, RECORD_PREFIX + tabId]);
  }).catch(() => {});
}

chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  if (selection?.windowId === windowId && selection.tabId !== tabId) {
    finishSelection(selection, { status: "cancelled" });
  }
});
chrome.windows.onFocusChanged.addListener(windowId => {
  if (selection && selection.windowId !== windowId) finishSelection(selection, { status: "cancelled" });
});
chrome.tabs.onRemoved.addListener(tabId => forgetPage(tabId));
chrome.tabs.onReplaced.addListener((addedTabId, removedTabId) => forgetPage(removedTabId, addedTabId));

import {
  CALCULATOR_LIMIT, REFERENCE_TEXT_LIMIT, clearData, getCalculatorEntries, getExclusions, getPage, getPanelChoices,
  getTheme, parseExclusions, prepareLocalStorage, referenceText, removeFormSession, removePage, resetPageResults,
  saveExclusions, savePanelChoice, saveTheme, setCalculatorEntries, setPage, withoutReferenceDraft
} from "./storage.js";
import { MAX_NUMBER_TEXT, parseNumber } from "./features/calculator.js";
import { getReferenceView, updateReferences } from "./features/references.js";
import { addVerification, getVerificationView, updateVerification } from "./features/verification.js";
import { readFormDifferences, updateFormDifferences } from "./features/form-differences.js";

const CALCULATOR_MENU = "add-to-calculator";
const REFERENCE_MENU = "save-reference";
const VERIFY_MENU = "verify-reference";
const panelUrl = chrome.runtime.getURL("sidepanel.html");
const PAGE_REPLY_LIMIT = 3000;
let pending = prepareLocalStorage().catch(() => {});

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
  if (sender.id !== chrome.runtime.id || sender.url !== panelUrl || sender.tab) return;
  if (!message || typeof message.type !== "string") return;

  enqueue(() => handlePanelMessage(message)).then(respond, () => respond({ status: "error" }));
  return true;
});

async function handlePanelMessage(message) {
  switch (message.type) {
    case "read-theme":
      return { status: "ok", theme: await getTheme() };
    case "save-theme":
      return { status: await saveTheme(message.theme) ? "ok" : "invalid" };
    case "read-panel-choices":
      return { status: "ok", ...await getPanelChoices() };
    case "save-panel-choice":
      return { status: await savePanelChoice(message.key, message.value) ? "ok" : "invalid" };
    case "read-exclusions":
      return { status: "ok", exclusions: await getExclusions() };
    case "save-exclusions": {
      const exclusions = parseExclusions(message.text);
      if (!exclusions) return { status: "invalid" };
      await prepareLocalStorage();
      const current = await getExclusions().catch(() => null);
      if (!current || current.length !== exclusions.length || exclusions.some(id => !current.includes(id))) {
        await resetPageResults();
      } else if (exclusions.every((id, index) => id === current[index])) {
        return { status: "ok", exclusions };
      }
      await saveExclusions(exclusions);
      return { status: "ok", exclusions };
    }
    case "clear-data":
      await clearData((tabId, documentId) => sendToPage(tabId, documentId, { type: "disconnect" }));
      return { status: "ok" };
    case "calculator-update":
      return { status: await updateCalculator(message) };
    case "references-read": {
      const view = await getReferenceView();
      const page = await getConnectedPage(message, true);
      return { status: "ok", ...view, draft: page?.referenceDraft ?? null };
    }
    case "references-update":
      return { status: await handleReferenceUpdate(message) };
    case "verification-read":
      return { status: "ok", ...await getVerificationView(await getConnectedPage(message)) };
    case "verification-update":
      return { status: await updateVerification(await getConnectedPage(message), message) };
    case "scroll-map-target": {
      const page = await getConnectedPage(message);
      if (!page) return { status: "disconnected" };
      return { status: "ok", documentId: page.documentId, exclusions: await getExclusions() };
    }
    case "form-difference-read":
    case "form-difference-update": {
      const page = await getConnectedPage(message);
      const sendPage = request => sendToPage(message.tabId, page.documentId, request);
      if (message.type === "form-difference-read") {
        return { status: "ok", ...await readFormDifferences(page, message.tabId, sendPage) };
      }
      return { status: await updateFormDifferences(page, message, sendPage, getExclusions) };
    }
    case "page-status":
    case "connect-page": {
      if (!Number.isInteger(message.windowId) || message.windowId < 0) return { status: "invalid" };
      const [tab] = await chrome.tabs.query({ active: true, windowId: message.windowId });
      if (!Number.isInteger(tab?.id)) return { status: "unavailable" };
      if (message.type === "connect-page") {
        return message.tabId === tab.id ? connectPage(tab) : { status: "disconnected" };
      }
      const page = tab.id === message.tabId ? await readConnectedPage(tab.id) : null;
      return page ? { status: "connected", result: page.result } : { status: "disconnected" };
    }
    default:
      return { status: "invalid" };
  }
}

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

async function updateCalculator({ action, id, text }) {
  if (action === "clear") {
    await setCalculatorEntries([]);
    return "ok";
  }
  if (!["add", "edit", "remove"].includes(action)) return "invalid";
  if (action !== "add" && typeof id !== "string") return "invalid";

  const entries = await getCalculatorEntries();
  const index = entries.findIndex(entry => entry.id === id);
  if (action !== "add" && index === -1) return "missing-entry";
  if (action === "remove") {
    entries.splice(index, 1);
  } else {
    const parsed = parseNumber(text);
    if (parsed.error) return parsed.error;
    if (action === "add") {
      if (entries.length === CALCULATOR_LIMIT) return "list-full";
      entries.push({ id: crypto.randomUUID(), value: parsed.value });
    } else {
      entries[index] = { id, value: parsed.value };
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

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const reference = info.menuItemId === REFERENCE_MENU;
  const verify = info.menuItemId === VERIFY_MENU;
  if ((!reference && !verify && info.menuItemId !== CALCULATOR_MENU) || !Number.isInteger(tab?.id)) return;
  const tabId = tab.id;
  const mainFrame = info.frameId === 0 || (info.frameId === undefined && info.frameUrl === undefined);
  const pageUrl = mainFrame && typeof info.pageUrl === "string" ? info.pageUrl : null;
  enqueue(async () => {
    const page = await getPage(tabId);
    if (!page) return;
    // An invalid source or unreadable rules still consume the pending gesture.
    const exclusions = pageUrl ? await getExclusions().catch(() => null) : null;
    const maxLength = reference || verify ? REFERENCE_TEXT_LIMIT : MAX_NUMBER_TEXT;
    const reply = await sendToPage(tabId, page.documentId, {
      type: "read-selection", pageUrl, exclusions, maxLength, includeHints: verify
    });
    let result = reply?.result === "excluded" ? "excluded" : "unknown";
    if (reply?.result === "page-text" || reply?.result === "field") {
      const text = reply.text;
      if (typeof text !== "string" || text.length > maxLength) {
        result = reference ? "reference-invalid" : verify ? "verification-invalid" : "calculator-invalid";
      } else if (!matchesSelection(text, info, maxLength)) {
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
  }).catch(() => {});
});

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
    enqueue(async () => {
      const page = await getPage(tabId);
      if (!page) return;
      await sendToPage(tabId, page.documentId, { type: "disconnect" });
      await removePage(tabId);
    }).catch(() => {});
  }
});

function forgetPage(tabId) {
  enqueue(() => removePage(tabId)).catch(() => {});
}

chrome.tabs.onRemoved.addListener(forgetPage);
chrome.tabs.onReplaced.addListener((addedTabId, removedTabId) => forgetPage(removedTabId));

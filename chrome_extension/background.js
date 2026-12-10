import { clearData, getExclusions, getPage, parseExclusions, removePage, resetPageResults, saveExclusions, setPage } from "./storage.js";

const MENU_ID = "check-selection";
const panelUrl = chrome.runtime.getURL("sidepanel.html");
let pending = Promise.resolve();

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
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "Check selection eligibility",
      contexts: ["selection"],
      documentUrlPatterns: ["http://*/*", "https://*/*", "file:///*"]
    }, () => { void chrome.runtime.lastError; });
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
    case "read-exclusions":
      return { status: "ok", exclusions: await getExclusions() };
    case "save-exclusions": {
      const exclusions = parseExclusions(message.text);
      if (!exclusions) return { status: "invalid" };
      await resetPageResults();
      await saveExclusions(exclusions);
      return { status: "ok", exclusions };
    }
    case "clear-data":
      await clearData((tabId, documentId) => sendToPage(tabId, documentId, { type: "disconnect" }));
      return { status: "ok" };
    case "page-status":
    case "connect-page": {
      if (!Number.isInteger(message.windowId) || message.windowId < 0) return { status: "invalid" };
      const [tab] = await chrome.tabs.query({ active: true, windowId: message.windowId });
      if (!Number.isInteger(tab?.id)) return { status: "unavailable" };
      if (message.type === "connect-page") {
        return message.tabId === tab.id ? connectPage(tab.id) : { status: "disconnected" };
      }
      const page = await getPage(tab.id);
      if (!page) return { status: "disconnected" };
      const reply = await sendToPage(tab.id, page.documentId, { type: "page-status" });
      if (reply?.status === "connected") return { status: "connected", result: page.result };
      await removePage(tab.id);
      return { status: "disconnected" };
    }
    default:
      return { status: "invalid" };
  }
}

async function connectPage(tabId) {
  let injection;
  try {
    [injection] = await chrome.scripting.executeScript({
      target: { tabId },
      files: ["content.js"]
    });
  } catch {
    return { status: "unavailable" };
  }
  if (injection?.frameId !== 0 || typeof injection.documentId !== "string" || !injection.documentId) {
    return { status: "unavailable" };
  }

  const { documentId } = injection;
  const reply = await sendToPage(tabId, documentId, { type: "connect" });
  if (reply?.status !== "connected") return { status: "unavailable" };
  await setPage(tabId, { documentId, result: null });
  return { status: "connected", result: null };
}

async function sendToPage(tabId, documentId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message, { documentId });
  } catch {
    return null;
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID || !Number.isInteger(tab?.id)) return;
  // Read routing metadata only. Chrome may supply selectionText for excluded fields.
  const tabId = tab.id;
  const mainFrame = info.frameId === 0 || (info.frameId === undefined && info.frameUrl === undefined);
  const pageUrl = mainFrame && typeof info.pageUrl === "string" ? info.pageUrl : null;
  enqueue(async () => {
    const page = await getPage(tabId);
    if (!page) return;
    // An invalid source or unreadable rules still consume the pending gesture.
    const exclusions = pageUrl ? await getExclusions().catch(() => null) : null;
    const reply = await sendToPage(tabId, page.documentId, { type: "check-selection", pageUrl, exclusions });
    const result = ["page-text", "field", "excluded"].includes(reply?.result)
      ? reply.result : "unknown";
    if (result !== page.result) await setPage(tabId, { documentId: page.documentId, result });
  }).catch(() => {});
});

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

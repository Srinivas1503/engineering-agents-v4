import { EXCLUSIONS_KEY, MAX_EXCLUSIONS_TEXT, PAGE_PREFIX } from "./storage.js";

const connectButton = document.querySelector("#connect");
const pageStatus = document.querySelector("#page-status");
const settingsStatus = document.querySelector("#settings-status");
const exclusionsInput = document.querySelector("#exclusions");
const saveButton = document.querySelector("#save-exclusions");
const clearButton = document.querySelector("#clear-data");
const windowId = (await chrome.windows.getCurrent()).id;
let pageRequest = 0;
let activeTabId;
let savedExclusions = "";
exclusionsInput.maxLength = MAX_EXCLUSIONS_TEXT;

const phases = {
  calculator: 2,
  references: 3,
  verification: 4,
  differences: 5,
  "scroll-map": 6
};

const navigation = document.querySelectorAll("[data-section]");
for (const button of navigation) {
  button.addEventListener("click", () => {
    for (const item of navigation) item.removeAttribute("aria-current");
    button.setAttribute("aria-current", "true");
    document.querySelector("#section-title").textContent = button.textContent;
    document.querySelector("#section-status").textContent = `Planned for Phase ${phases[button.dataset.section]}.`;
  });
}

async function send(message) {
  try {
    return await chrome.runtime.sendMessage(message) ?? { status: "error" };
  } catch {
    return { status: "error" };
  }
}

async function refreshPage(type = "page-status") {
  const request = ++pageRequest;
  const reply = await send({ type, windowId, tabId: activeTabId });
  if (request !== pageRequest) return;

  const eligibility = {
    "page-text": "Eligible page text.",
    field: "Eligible form field.",
    excluded: "Excluded field.",
    unknown: "Could not verify the selection source."
  };
  const status = {
    connected: "Connected. Select text and use Check selection eligibility.",
    disconnected: "Open Form Helper from the toolbar on this tab, then connect.",
    unavailable: "Page access is unavailable. Reopen Form Helper from the toolbar on a supported page.",
    error: "Could not check page access. Try connecting again."
  };
  pageStatus.textContent = eligibility[reply.result] ?? status[reply.status] ?? status.error;
}

connectButton.addEventListener("click", async () => {
  connectButton.disabled = true;
  await refreshPage("connect-page");
  connectButton.disabled = false;
});

function applyExclusions(exclusions, replaceDraft) {
  const hasDraft = exclusionsInput.value !== savedExclusions;
  savedExclusions = exclusions.join("\n");
  if (replaceDraft || !hasDraft) exclusionsInput.value = savedExclusions;
}

async function refreshExclusions(replaceDraft = false) {
  const reply = await send({ type: "read-exclusions" });
  if (reply.status === "ok") {
    applyExclusions(reply.exclusions, replaceDraft);
  } else {
    settingsStatus.textContent = "Could not load field exclusions. Save a new list or clear stored data.";
  }
}

function setSettingsBusy(busy) {
  exclusionsInput.readOnly = busy;
  saveButton.disabled = busy;
  clearButton.disabled = busy;
}

document.querySelector("#exclusions-form").addEventListener("submit", async event => {
  event.preventDefault();
  setSettingsBusy(true);
  const reply = await send({ type: "save-exclusions", text: exclusionsInput.value });
  if (reply.status === "ok") {
    applyExclusions(reply.exclusions, true);
    settingsStatus.textContent = "Field exclusions saved.";
  } else {
    settingsStatus.textContent = reply.status === "invalid"
      ? "Enter up to 100 field names or IDs, with at most 100 characters each."
      : "Could not save field exclusions.";
  }
  setSettingsBusy(false);
});

clearButton.addEventListener("click", async () => {
  setSettingsBusy(true);
  const reply = await send({ type: "clear-data" });
  if (reply.status === "ok") {
    applyExclusions([], true);
    settingsStatus.textContent = "Stored data cleared.";
    await refreshPage();
  } else {
    settingsStatus.textContent = "Could not clear all stored data. Try again.";
  }
  setSettingsBusy(false);
});

chrome.tabs.onActivated.addListener(info => {
  if (info.windowId !== windowId) return;
  activeTabId = info.tabId;
  refreshPage();
});
chrome.tabs.onReplaced.addListener((addedTabId, removedTabId) => {
  if (removedTabId !== activeTabId) return;
  activeTabId = addedTabId;
  refreshPage();
});
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (tab.windowId === windowId && tab.active && (change.status || change.url !== undefined)) refreshPage();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session" && Object.hasOwn(changes, PAGE_PREFIX + activeTabId)) refreshPage();
  if (area === "local" && Object.hasOwn(changes, EXCLUSIONS_KEY)) {
    refreshExclusions(changes[EXCLUSIONS_KEY].newValue === undefined);
  }
});

setSettingsBusy(true);
const [initialTab] = await chrome.tabs.query({ active: true, windowId });
activeTabId ??= initialTab?.id;
await Promise.all([refreshPage(), refreshExclusions()]);
connectButton.disabled = false;
setSettingsBusy(false);


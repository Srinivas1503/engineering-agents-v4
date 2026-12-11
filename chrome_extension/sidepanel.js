import {
  DEFAULT_PANEL_SECTION, EXCLUSIONS_KEY, MAX_EXCLUSIONS_TEXT, PAGE_PREFIX, PANEL_SECTION_KEY, QUICK_ACTIONS_KEY,
  RECORD_PREFIX, REFERENCES_KEY, THEME_KEY
} from "./storage.js";
import { calculatorErrors, setupCalculator } from "./features/calculator.js";
import { setupReferences } from "./features/references.js";
import { setupVerification } from "./features/verification.js";
import { setupFieldMapping } from "./features/field-mapping.js";
import { setupFormDifferences } from "./features/form-differences.js";

const themeSelect = document.querySelector("#theme");
const themeStatus = document.querySelector("#theme-status");
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
let themeRequest = 0;
let savingTheme = false;

function applyTheme(theme) {
  themeSelect.value = theme;
  document.documentElement.dataset.theme = theme === "system"
    ? (systemTheme.matches ? "dark" : "light")
    : theme;
}

applyTheme("system");
systemTheme.addEventListener("change", () => {
  if (themeSelect.value === "system") applyTheme("system");
});

async function refreshTheme(saveFailed = false) {
  if (savingTheme) return;
  const request = ++themeRequest;
  const reply = await send({ type: "read-theme" });
  if (request !== themeRequest) return;
  if (reply.status === "ok") applyTheme(reply.theme);
  themeStatus.textContent = saveFailed ? "Could not save the theme."
    : reply.status !== "ok" ? "Could not load the saved theme." : "";
}

themeSelect.addEventListener("change", async () => {
  const request = ++themeRequest;
  const theme = themeSelect.value;
  savingTheme = true;
  applyTheme(theme);
  themeStatus.textContent = "";
  const reply = await send({ type: "save-theme", theme });
  if (request !== themeRequest) return;
  savingTheme = false;
  await refreshTheme(reply.status !== "ok");
});

const connectButton = document.querySelector("#connect");
const newRecord = document.querySelector("#new-record");
const confirmProfile = document.querySelector("#confirm-record-profile");
const recordStatus = document.querySelector("#record-status");
let recordTarget;
let recordBusy = false;
let resetCalculator = () => {};
const connectionIndicator = document.querySelector("#connection-indicator");
const pageStatus = document.querySelector("#page-status");
const settingsStatus = document.querySelector("#settings-status");
const exclusionsInput = document.querySelector("#exclusions");
const saveButton = document.querySelector("#save-exclusions");
const clearButton = document.querySelector("#clear-data");
const quickActionsToggle = document.querySelector("#quick-actions-enabled");
const quickActionsStatus = document.querySelector("#quick-actions-status");
let quickActionsSaving = false;
let quickActionsRequest = 0;
const windowId = (await chrome.windows.getCurrent()).id;
const closePanel = document.querySelector("#close-panel");
const panelStatus = document.querySelector("#panel-status");
if (Number.isInteger(windowId) && windowId >= 0 && typeof chrome.sidePanel?.close === "function") {
  closePanel.hidden = false;
  closePanel.addEventListener("click", async () => {
    if (closePanel.disabled) return;
    closePanel.disabled = true;
    panelStatus.textContent = "";
    try {
      await chrome.sidePanel.close({ windowId });
    } catch {
      panelStatus.textContent = "Could not close Form Helper. Use Chrome’s native close button.";
    } finally {
      closePanel.disabled = false;
    }
  });
}

let pageRequest = 0;
let activeTabId;
let savedExclusions = "";
exclusionsInput.maxLength = MAX_EXCLUSIONS_TEXT;

const navigation = [...document.querySelectorAll("[data-section]")];
let sectionChanged = false;
const panelContent = document.querySelector("#panel-content");
const calculator = document.querySelector("#calculator");
const references = document.querySelector("#references");
const verification = document.querySelector("#verification");
const differences = document.querySelector("#form-differences");
const sectionTitle = document.querySelector("#section-title");
function showSection(section) {
  const button = navigation.find(item => item.dataset.section === section);
  if (!button || button.hasAttribute("aria-current")) return;
  for (const item of navigation) item.removeAttribute("aria-current");
  button.setAttribute("aria-current", "true");
  sectionTitle.textContent = button.getAttribute("aria-label");
  calculator.hidden = section !== "calculator";
  references.hidden = section !== "references";
  verification.hidden = section !== "verification";
  differences.hidden = section !== "differences";
  formPanel.setOpen(!differences.hidden);
  panelContent.scrollTop = 0;
}

function resetSection() {
  sectionChanged = true;
  showSection(DEFAULT_PANEL_SECTION);
  panelStatus.textContent = "";
}

async function send(message) {
  try {
    return await chrome.runtime.sendMessage(message) ?? { status: "error" };
  } catch {
    return { status: "error" };
  }
}

const referencePanel = setupReferences(send, () => ({ windowId, tabId: activeTabId }));
const verificationPanel = setupVerification(send, () => ({ windowId, tabId: activeTabId }));
const fieldMappingPanel = setupFieldMapping(send, () => ({ windowId, tabId: activeTabId }));
const formPanel = setupFormDifferences(send, () => ({ windowId, tabId: activeTabId }));

async function refreshPage(type = "page-status") {
  const request = ++pageRequest;
  const tabId = activeTabId;
  const reply = await send({ type, windowId, tabId });
  if (request !== pageRequest) return;
  recordTarget = reply.status === "connected" && reply.documentId ? {
    tabId, windowId, documentId: reply.documentId, recordId: reply.recordId ?? null, profileId: reply.profile?.id
  } : undefined;
  newRecord.disabled = recordBusy || !recordTarget;
  confirmProfile.hidden = !reply.needsProfile || !reply.profile;
  confirmProfile.disabled = recordBusy;
  if (reply.needsProfile) {
    recordStatus.textContent = reply.profile ? "Confirm “" + reply.profile.name + "” before verifying this record."
      : "Choose a reference profile before verifying this record.";
  } else {
    recordStatus.textContent = "";
  }

  const eligibility = {
    "page-text": "Eligible page text.",
    field: "Eligible form field.",
    excluded: "Excluded field.",
    unknown: "Could not verify the selection source.",
    "calculator-added": "Number added to Calculator.",
    "calculator-invalid": calculatorErrors["invalid-number"],
    "calculator-range": calculatorErrors["out-of-range"],
    "calculator-full": calculatorErrors["list-full"],
    "calculator-error": calculatorErrors.error,
    "reference-staged": "Highlighted text is ready in References.",
    "reference-invalid": "Select nonempty text of up to 1,500 characters.",
    "verification-added": "Result added to Verification.",
    "verification-invalid": "Select nonempty text of up to 1,500 characters.",
    "verification-full": "The checklist is full. Remove a result before verifying another value.",
    "verification-error": "Could not verify the selection. Check the active reference profile.",
    "confirm-profile": "Confirm the reference profile before verifying this record.",
    "quick-copied": "Selection copied.",
    "quick-copy-unavailable": "Could not copy with Quick Actions. Use Chrome’s Copy command on the highlighted content."
  };
  const status = {
    connected: "Connected. Highlight text or a supported form value to use page actions.",
    disconnected: "Open Form Helper from the toolbar on this tab, then connect.",
    unavailable: "There is no active page to connect to.",
    "unsupported-page": "Chrome blocks access to this page. Switch to the local test file or a regular webpage.",
    "file-access-disabled": "Enable Allow access to file URLs in Form Helper’s extension details, then reopen the file.",
    "file-access-unavailable": "Open the file directly in Chrome. Click the pinned Form Helper icon on that tab, then connect again.",
    "tab-access-unavailable": "Click the pinned Form Helper icon on the target tab, then connect again. For local files, check Allow access to file URLs.",
    "connection-failed": "Could not connect to this document. Reload the page, open Form Helper from the toolbar, and try again.",
    error: "Could not check page access. Try connecting again."
  };
  const connectionState = {
    connected: "Connected",
    disconnected: "Not connected",
    unavailable: "Unavailable",
    "unsupported-page": "Unavailable"
  };
  connectionIndicator.dataset.state = Object.hasOwn(connectionState, reply.status) ? reply.status : "attention";
  connectionIndicator.textContent = connectionState[connectionIndicator.dataset.state] ?? "Needs attention";
  pageStatus.textContent = eligibility[reply.result] ?? status[reply.status] ?? status.error;
}

connectButton.addEventListener("click", async () => {
  connectButton.disabled = true;
  connectionIndicator.dataset.state = "checking";
  connectionIndicator.textContent = "Checking";
  pageStatus.textContent = "Connecting to the page…";
  await refreshPage("connect-page");
  await refreshPage();
  connectButton.disabled = false;
});

async function updateRecord(type) {
  if (!recordTarget || recordBusy || recordTarget.tabId !== activeTabId) return;
  const target = recordTarget;
  if (type === "new-record" && !window.confirm("Start a new record here? This clears the shared calculator and this tab’s verification, form comparisons, checkpoints and current selection.")) return;
  recordBusy = newRecord.disabled = confirmProfile.disabled = true;
  const reply = await send({ type, ...target, confirmed: true });
  try {
    if (reply.status === "ok" && type === "new-record" && activeTabId === target.tabId
      && recordTarget?.documentId === target.documentId) {
      resetCalculator({ keepOperation: true });
      referencePanel.clearCapture();
      fieldMappingPanel.clearPage();
      verificationPanel.clearPage();
      formPanel.clearPage();
      await Promise.all([referencePanel.refresh(), verificationPanel.refresh(), formPanel.refresh()]);
    }
  } finally {
    recordBusy = false;
    await refreshPage();
  }
  if (reply.status !== "ok" && activeTabId === target.tabId) {
    recordStatus.textContent = "The page or record changed. Check the current page and try again.";
  }
}

newRecord.addEventListener("click", () => updateRecord("new-record"));
confirmProfile.addEventListener("click", () => updateRecord("confirm-record-profile"));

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

async function refreshQuickActions() {
  if (quickActionsSaving) return;
  const request = ++quickActionsRequest;
  const reply = await send({ type: "read-quick-actions" });
  if (request !== quickActionsRequest) return;
  if (reply.status !== "ok") {
    quickActionsStatus.textContent = "Could not load the Quick Actions preference.";
    return;
  }
  quickActionsToggle.checked = reply.enabled;
  quickActionsToggle.disabled = false;
}

quickActionsToggle.addEventListener("change", async () => {
  quickActionsSaving = true;
  quickActionsRequest++;
  quickActionsToggle.disabled = true;
  const reply = await send({ type: "save-quick-actions", enabled: quickActionsToggle.checked });
  quickActionsSaving = false;
  quickActionsStatus.textContent = reply.status === "ok" ? "" : "Could not save the Quick Actions preference.";
  await refreshQuickActions();
});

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
    themeStatus.textContent = "";
    refreshTheme();
    resetSection();
    resetCalculator();
    referencePanel.reset();
    verificationPanel.clearPage();
    fieldMappingPanel.clearPage();
    formPanel.clearPage();
    settingsStatus.textContent = "Stored data cleared.";
    await Promise.all([refreshPage(), referencePanel.refresh(), verificationPanel.refresh(), formPanel.refresh()]);
  } else {
    settingsStatus.textContent = "Could not clear all stored data. Try again.";
  }
  setSettingsBusy(false);
});

chrome.tabs.onActivated.addListener(info => {
  if (info.windowId !== windowId) return;
  activeTabId = info.tabId;
  referencePanel.clearCapture();
  verificationPanel.clearPage();
  fieldMappingPanel.clearPage();
  formPanel.clearPage();
  refreshPage();
  referencePanel.refresh();
  verificationPanel.refresh();
  formPanel.refresh();
});
chrome.tabs.onReplaced.addListener((addedTabId, removedTabId) => {
  if (removedTabId !== activeTabId) return;
  activeTabId = addedTabId;
  referencePanel.clearCapture();
  verificationPanel.clearPage();
  fieldMappingPanel.clearPage();
  formPanel.clearPage();
  refreshPage();
  referencePanel.refresh();
  verificationPanel.refresh();
  formPanel.refresh();
});
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (tab.windowId === windowId && tab.active && (change.status || change.url !== undefined)) refreshPage();
  if (tabId === activeTabId && (change.status === "loading" || change.url !== undefined)) {
    referencePanel.clearCapture();
    referencePanel.refresh();
    verificationPanel.clearPage();
    fieldMappingPanel.clearPage();
    verificationPanel.refresh();
    formPanel.clearPage();
    formPanel.refresh();
  }
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session") {
    if (Object.hasOwn(changes, PAGE_PREFIX + activeTabId) || Object.hasOwn(changes, RECORD_PREFIX + activeTabId)
      || Object.hasOwn(changes, REFERENCES_KEY)) refreshPage();
    if (Object.hasOwn(changes, PANEL_SECTION_KEY) && changes[PANEL_SECTION_KEY].newValue === undefined) {
      resetSection();
    }
  }
  if (area === "local" && Object.hasOwn(changes, EXCLUSIONS_KEY)) {
    refreshExclusions(changes[EXCLUSIONS_KEY].newValue === undefined);
  }
  if (area === "local" && Object.hasOwn(changes, THEME_KEY)) refreshTheme();
  if (area === "local" && Object.hasOwn(changes, QUICK_ACTIONS_KEY)) refreshQuickActions();
});

setSettingsBusy(true);
refreshTheme();
const initialChoices = send({ type: "read-panel-choices" });
const [initialTab] = await chrome.tabs.query({ active: true, windowId });
activeTabId ??= initialTab?.id;
for (const button of navigation) {
  button.addEventListener("click", async () => {
    sectionChanged = true;
    const section = button.dataset.section;
    showSection(section);
    panelStatus.textContent = "";
    const reply = await send({ type: "save-panel-choice", key: PANEL_SECTION_KEY, value: section });
    if (reply.status !== "ok" && button.hasAttribute("aria-current")) {
      panelStatus.textContent = "Could not remember the selected feature.";
    }
  });
}

const restoreSection = initialChoices.then(reply => {
  if (!sectionChanged && reply.status === "ok") showSection(reply.section);
});
[resetCalculator] = await Promise.all([
  setupCalculator(send, initialChoices, () => ({ windowId, tabId: activeTabId })),
  refreshPage(), refreshExclusions(), refreshQuickActions(), referencePanel.refresh(),
  verificationPanel.refresh(), restoreSection
]);
connectButton.disabled = false;
setSettingsBusy(false);


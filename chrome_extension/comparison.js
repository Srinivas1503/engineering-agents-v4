import { getTheme, isComparisonId, FORM_PREFIX, PAGE_PREFIX, THEME_KEY } from "./storage.js";
import { displayValue } from "./features/form-differences.js";

const status = document.querySelector("#comparison-status");
const content = document.querySelector("#comparison-content");
const form = document.querySelector("#comparison-form");
const baseline = document.querySelector("#comparison-baseline");
const summary = document.querySelector("#comparison-summary");
const filter = document.querySelector("#comparison-filter");
const rows = document.querySelector("#comparison-rows");
const empty = document.querySelector("#comparison-empty");
const unavailable = document.querySelector("#comparison-unavailable");
const unavailableList = document.querySelector("#comparison-unavailable-list");
const system = matchMedia("(prefers-color-scheme: dark)");
let theme = "system";
let themeVersion = 0;
let version = 0;
let sourceTabId;
let comparison;

function applyTheme() {
  document.documentElement.dataset.theme = theme === "system" ? (system.matches ? "dark" : "light") : theme;
}

async function refreshTheme() {
  const request = ++themeVersion;
  const selected = await getTheme().catch(() => "system");
  if (request !== themeVersion) return;
  theme = selected;
  applyTheme();
}

function cell(label, value) {
  const group = document.createElement("div");
  group.className = "comparison-cell";
  const title = document.createElement("dt");
  title.textContent = label;
  const text = document.createElement("dd");
  text.textContent = displayValue(value);
  group.append(title, text);
  return group;
}

function renderRows() {
  const fields = comparison?.rows.filter(field => filter.value === "all" || field.status !== "Unchanged") ?? [];
  rows.replaceChildren(...fields.map(field => {
    const row = document.createElement("li");
    row.className = field.status === "Unchanged" ? "comparison-row" : "comparison-row comparison-changed";
    row.dataset.status = field.status;
    const heading = document.createElement("h3");
    heading.className = "comparison-heading";
    heading.textContent = field.label + " · " + field.status;
    const values = document.createElement("dl");
    values.className = "comparison-values";
    const savedTarget = comparison.targetId !== null;
    values.append(cell(savedTarget ? "From" : "Previous", field.before), cell(savedTarget ? "To" : "Current", field.after));
    row.append(heading, values);
    if (savedTarget) return row;
    const locate = document.createElement("button");
    locate.type = "button";
    locate.textContent = "Locate Field";
    locate.setAttribute("aria-label", "Locate " + field.label);
    locate.addEventListener("click", async () => {
      const request = version;
      const reply = await chrome.runtime.sendMessage({ type: "comparison-locate", id: comparison.id, fieldId: field.id })
        .catch(() => ({ status: "error" }));
      if (request !== version) return;
      status.hidden = reply?.status === "ok";
      status.textContent = status.hidden ? "" : "The source field is unavailable. Compare the form again if it changed.";
    });
    row.append(locate);
    return row;
  }));
  empty.textContent = filter.value === "all" ? "No comparable fields." : "No changed fields.";
  empty.hidden = fields.length > 0;
}

async function refresh() {
  const request = ++version;
  const id = location.hash.slice(1);
  comparison = undefined;
  content.hidden = true;
  rows.replaceChildren();
  unavailableList.replaceChildren();
  form.textContent = baseline.textContent = summary.textContent = "";
  status.hidden = false;
  status.textContent = "Checking comparison…";
  const reply = isComparisonId(id)
    ? await chrome.runtime.sendMessage({ type: "comparison-read", id }).catch(() => ({ status: "error" }))
    : { status: "expired" };
  if (request !== version) return;
  if (reply?.status !== "ok") {
    status.textContent = reply?.status === "error" ? "Could not check the source page. Reload this tab to retry."
      : "This comparison is no longer available. Compare the form again in Form Helper.";
    return;
  }
  sourceTabId = reply.sourceTabId;
  comparison = reply.comparison;
  form.textContent = reply.formLabel;
  const sourceLabel = (name, time) => name + (time ? " (" + new Date(time).toLocaleString() + ")" : "");
  baseline.textContent = "From " + sourceLabel(comparison.baselineName, comparison.baselineAt)
    + " to " + sourceLabel(comparison.targetName, comparison.targetAt);
  const skipped = comparison.targetId === null
    ? `${comparison.previousSkipped} previous, ${comparison.currentSkipped} current`
    : `${comparison.previousSkipped} from, ${comparison.currentSkipped} to`;
  summary.textContent = comparison.changeCount + " changed · " + comparison.rows.length + " comparable"
    + (comparison.unavailable.length ? " · " + comparison.unavailable.length + " not compared" : "")
    + (comparison.previousSkipped || comparison.currentSkipped
      ? " · Skipped during capture: " + skipped : "");
  unavailable.hidden = !comparison.unavailable.length;
  for (const entry of comparison.unavailable) {
    const item = document.createElement("li");
    item.textContent = entry.label + " · " + entry.reason;
    unavailableList.append(item);
  }
  renderRows();
  status.hidden = true;
  content.hidden = false;
}

filter.addEventListener("change", renderRows);
system.addEventListener("change", applyTheme);
window.addEventListener("focus", refresh);
window.addEventListener("hashchange", refresh);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && Object.hasOwn(changes, THEME_KEY)) refreshTheme();
  if (area !== "session" || sourceTabId === undefined) return;
  const formChange = changes[FORM_PREFIX + sourceTabId];
  const pageChange = changes[PAGE_PREFIX + sourceTabId];
  if ((formChange && formChange.newValue?.comparison?.id !== comparison?.id)
    || pageChange?.oldValue?.documentId !== pageChange?.newValue?.documentId) refresh();
});
applyTheme();
refreshTheme();
refresh();

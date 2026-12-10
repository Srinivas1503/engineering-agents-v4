export const EXCLUSIONS_KEY = "fieldExclusions";
export const PAGE_PREFIX = "page:";
export const CALCULATOR_KEY = "calculatorEntries";
export const CALCULATOR_LIMIT = 100;
const MAX_EXCLUSIONS = 100;
const MAX_IDENTIFIER = 100;
export const MAX_EXCLUSIONS_TEXT = MAX_EXCLUSIONS * (MAX_IDENTIFIER + 2) - 2;
const validResults = new Set([
  "page-text", "field", "excluded", "unknown", "calculator-added", "calculator-invalid",
  "calculator-range", "calculator-full", "calculator-error"
]);

function isIdentifier(value) {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_IDENTIFIER
    && value === value.trim() && !/[\x00-\x1F\x7F]/.test(value);
}

export function parseExclusions(text) {
  if (typeof text !== "string" || text.length > MAX_EXCLUSIONS_TEXT) return null;

  const identifiers = [...new Set(text.split(/\r?\n/).map(line => line.trim()).filter(Boolean))];
  return identifiers.length <= MAX_EXCLUSIONS && identifiers.every(isIdentifier) ? identifiers : null;
}

export async function getExclusions() {
  const stored = (await chrome.storage.local.get(EXCLUSIONS_KEY))[EXCLUSIONS_KEY];
  if (stored === undefined) return [];
  if (Array.isArray(stored) && stored.length <= MAX_EXCLUSIONS && stored.every(isIdentifier)) return stored;
  // A corrupt exclusion list must not silently enable capture.
  throw new Error("Invalid field exclusions");
}

export function saveExclusions(identifiers) {
  return chrome.storage.local.set({ [EXCLUSIONS_KEY]: identifiers });
}

export async function getCalculatorEntries() {
  const entries = (await chrome.storage.session.get(CALCULATOR_KEY))[CALCULATOR_KEY];
  if (entries === undefined) return [];
  if (!Array.isArray(entries) || entries.length > CALCULATOR_LIMIT
    || !entries.every(entry => typeof entry?.id === "string" && entry.id && Number.isFinite(entry.value))
    || new Set(entries.map(entry => entry.id)).size !== entries.length) {
    throw new Error("Invalid calculator entries");
  }
  return entries;
}

export function setCalculatorEntries(entries) {
  return chrome.storage.session.set({ [CALCULATOR_KEY]: entries });
}

export async function getPage(tabId) {
  const key = PAGE_PREFIX + tabId;
  const page = (await chrome.storage.session.get(key))[key];
  if (!page || typeof page.documentId !== "string" || !page.documentId) return null;
  if (page.result !== null && !validResults.has(page.result)) return null;
  return { documentId: page.documentId, result: page.result };
}

export function setPage(tabId, page) {
  return chrome.storage.session.set({ [PAGE_PREFIX + tabId]: page });
}

export function removePage(tabId) {
  return chrome.storage.session.remove(PAGE_PREFIX + tabId);
}

async function pageEntries() {
  const entries = await chrome.storage.session.get(null);
  return Object.entries(entries).filter(([key, page]) =>
    /^page:\d+$/.test(key) && typeof page?.documentId === "string" && page.documentId);
}

export async function resetPageResults() {
  const updates = Object.fromEntries((await pageEntries())
    .filter(([, page]) => page.result !== null)
    .map(([key, { documentId }]) => [key, { documentId, result: null }]));
  if (Object.keys(updates).length) await chrome.storage.session.set(updates);
}

export async function clearData(disconnect) {
  await Promise.all((await pageEntries()).map(([key, page]) =>
    disconnect(Number(key.slice(PAGE_PREFIX.length)), page.documentId)));
  const results = await Promise.allSettled([chrome.storage.session.clear(), chrome.storage.local.clear()]);
  if (results.some(result => result.status === "rejected")) throw new Error("Could not clear extension data");
}

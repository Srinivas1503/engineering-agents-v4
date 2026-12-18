import {
  CANONICAL_FIELDS, TEMPLATE_ALIAS_LIMIT, TEMPLATE_DESCRIPTION_LIMIT, builtInField, isCustomKey
} from "./features/reference-schema.js";

export const EXCLUSIONS_KEY = "fieldExclusions";
export const QUICK_ACTIONS_KEY = "quickActionsEnabled";
export const THEME_KEY = "panelTheme";
export const PANEL_SECTION_KEY = "panelSection";
export const CALCULATOR_OPERATION_KEY = "calculatorOperation";
export const DEFAULT_PANEL_SECTION = "calculator";
export const DEFAULT_CALCULATOR_OPERATION = "sum";
export const PAGE_PREFIX = "page:";
export const FORM_PREFIX = "form:";
export const DETAIL_PREFIX = "comparison-view:";
export const RECORD_PREFIX = "record:";
export const CHECKPOINT_LIMIT = 10;
export const CALCULATOR_KEY = "calculatorEntries";
export const CALCULATOR_LIMIT = 100;
export const REFERENCES_KEY = "referenceState";
export const SAVED_PROFILES_KEY = "savedReferenceProfiles";
export const SAVED_MAPPINGS_KEY = "savedFieldMappings";
export const REFERENCE_TEMPLATES_KEY = "referenceTemplates";
export const SAVED_MAPPING_LIMIT = 30;
export const REFERENCE_NAME_LIMIT = 100;
export const REFERENCE_TEXT_LIMIT = 1500;
export const PROFILE_LIMIT = 30;
export const REFERENCE_FIELD_LIMIT = 40;
export const REFERENCE_TEMPLATE_LIMIT = 15;
export const VERIFICATION_LIMIT = 50;
const MAX_EXCLUSIONS = 100;
const MAX_IDENTIFIER = 100;
export const MAX_EXCLUSIONS_TEXT = MAX_EXCLUSIONS * (MAX_IDENTIFIER + 2) - 2;
const validResults = new Set([
  "page-text", "field", "excluded", "unknown", "calculator-added", "calculator-invalid",
  "calculator-range", "calculator-full", "calculator-error", "reference-staged", "reference-invalid",
  "verification-added", "verification-invalid", "verification-full", "verification-error",
  "quick-copied", "quick-copy-unavailable", "confirm-profile"
]);
const verificationReasons = {
  exact: "matched", normalized: "matched", different: "mismatched",
  ambiguous: "not-verified", "choose-field": "not-verified", "suggested-field": "not-verified", "no-fields": "not-verified",
  "no-profile": "not-verified", "profile-changed": "not-verified", "field-changed": "not-verified",
  "exclusions-changed": "not-verified"
};

const panelChoices = {
  [PANEL_SECTION_KEY]: new Set([DEFAULT_PANEL_SECTION, "references", "verification", "differences", "ai"]),
  [CALCULATOR_OPERATION_KEY]: new Set([
    DEFAULT_CALCULATOR_OPERATION, "average", "difference", "multiply", "divide", "percentage", "unit-price"
  ])
};
const mappedResultReasons = {
  exact: "matched", normalized: "matched", different: "mismatched",
  "empty-value": "not-verified", "value-unavailable": "not-verified"
};

export async function getPanelChoices() {
  const keys = Object.keys(panelChoices);
  const stored = await chrome.storage.session.get(keys);
  const savedSection = stored[PANEL_SECTION_KEY];
  const section = panelChoices[PANEL_SECTION_KEY].has(savedSection) ? savedSection : DEFAULT_PANEL_SECTION;
  if (savedSection !== undefined && savedSection !== section) {
    // Repair obsolete choices without making the fallback depend on a successful write.
    await savePanelChoice(PANEL_SECTION_KEY, section).catch(() => {});
  }
  const operation = stored[CALCULATOR_OPERATION_KEY];
  return {
    section,
    operation: panelChoices[CALCULATOR_OPERATION_KEY].has(operation) ? operation : DEFAULT_CALCULATOR_OPERATION
  };
}

export async function savePanelChoice(key, value) {
  if (typeof key !== "string" || !Object.hasOwn(panelChoices, key) || !panelChoices[key].has(value)) return false;
  await chrome.storage.session.set({ [key]: value });
  return true;
}

let localAccess;

export function prepareLocalStorage() {
  if (!localAccess) {
    localAccess = chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }).catch(error => {
      localAccess = undefined;
      throw error;
    });
  }
  return localAccess;
}

function isTheme(value) {
  return value === "system" || value === "light" || value === "dark";
}

export async function getTheme() {
  await prepareLocalStorage();
  const { [THEME_KEY]: theme } = await chrome.storage.local.get(THEME_KEY);
  return isTheme(theme) ? theme : "system";
}

export async function saveTheme(theme) {
  if (!isTheme(theme)) return false;
  await prepareLocalStorage();
  await chrome.storage.local.set({ [THEME_KEY]: theme });
  return true;
}

export async function getQuickActions() {
  await prepareLocalStorage();
  const { [QUICK_ACTIONS_KEY]: enabled = true } = await chrome.storage.local.get(QUICK_ACTIONS_KEY);
  return enabled === true;
}

export async function saveQuickActions(enabled) {
  if (typeof enabled !== "boolean") return false;
  await prepareLocalStorage();
  await chrome.storage.local.set({ [QUICK_ACTIONS_KEY]: enabled });
  return true;
}

export function referenceName(value) {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name && name.length <= REFERENCE_NAME_LIMIT && !/[\x00-\x1F\x7F]/.test(name) ? name : null;
}

export function referenceText(value) {
  if (typeof value !== "string" || value.length > REFERENCE_TEXT_LIMIT
    || /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(value)) return null;
  return value.replace(/\r\n?/g, "\n");
}

function isId(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 80;
}

const isTemplateId = value => typeof value === "string"
  && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const isDigest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const named = value => typeof value === "string" && referenceName(value) === value;
const unique = items => new Set(items).size === items.length;

function validFieldDefinition({ key, aliases, description, origin }) {
  const custom = isCustomKey(key);
  return (custom || Boolean(builtInField(key)))
    && (origin === undefined || (custom && isTemplateId(origin)))
    && Array.isArray(aliases) && aliases.length <= TEMPLATE_ALIAS_LIMIT && aliases.every(named)
    && unique(aliases.map(alias => alias.toLowerCase()))
    && typeof description === "string" && description.length <= TEMPLATE_DESCRIPTION_LIMIT
    && description === description.trim() && !/[\x00-\x1F\x7F]/.test(description);
}

function fieldDefinition({ key, aliases, description, origin }) {
  return { key, aliases: [...aliases], description, ...(origin && { origin }) };
}

function validNamedItems(items, limit) {
  return Array.isArray(items) && items.length <= limit
    && items.every(item => isId(item?.id) && typeof item.name === "string" && referenceName(item.name) === item.name)
    && new Set(items.map(item => item.id)).size === items.length
    && new Set(items.map(item => item.name.toLowerCase())).size === items.length;
}

function validateProfiles(profiles) {
  if (!validNamedItems(profiles, PROFILE_LIMIT) || !profiles.every(profile =>
    validNamedItems(profile.fields, REFERENCE_FIELD_LIMIT) && profile.fields.every(field =>
      typeof field.value === "string" && referenceText(field.value) === field.value)
      && profile.fields.every(field => (field.key === undefined || validFieldDefinition(field))
        && (field.legacyName === undefined || named(field.legacyName)))
      && unique(profile.fields.flatMap(field => field.key === undefined ? [] : [field.key])))) {
    throw new Error("Invalid reference profiles");
  }
  return profiles.map(({ id, name, fields }) => ({
    id, name, fields: fields.map(field => ({
      id: field.id, name: field.name, value: field.value,
      ...(field.key && fieldDefinition(field)), ...(field.legacyName && { legacyName: field.legacyName })
    }))
  }));
}

export function normalizeReferenceTemplate(template) {
  if (!template || !(template.id === "personal" || isTemplateId(template.id)) || !isTemplateId(template.revision)
    || !named(template.name) || (template.id === "personal" && template.name !== "Personal Profile")
    || !Array.isArray(template.fields) || template.fields.length > REFERENCE_FIELD_LIMIT
    || !template.fields.every(field => field && named(field.name) && validFieldDefinition(field)
      && typeof field.enabled === "boolean" && (!isCustomKey(field.key) || isTemplateId(field.origin)))
    || !unique(template.fields.map(field => field.key))
    || !unique(template.fields.filter(field => field.enabled).map(field => field.name.toLowerCase()))
    || !unique(template.fields.flatMap(field => field.origin ? [field.origin] : []))
    || !CANONICAL_FIELDS.every(({ key }) => template.fields.some(field => field.key === key))) return null;
  return {
    id: template.id, name: template.name, revision: template.revision,
    fields: template.fields.map(field => ({
      ...fieldDefinition(field), name: field.name, enabled: field.enabled
    }))
  };
}

export async function getReferenceTemplates() {
  await prepareLocalStorage();
  const { [REFERENCE_TEMPLATES_KEY]: stored = [] } = await chrome.storage.local.get(REFERENCE_TEMPLATES_KEY);
  if (!Array.isArray(stored) || stored.length > REFERENCE_TEMPLATE_LIMIT + 1) throw new Error("Invalid reference templates");
  const templates = stored.map(normalizeReferenceTemplate);
  if (templates.some(item => !item) || !unique(templates.map(item => item.id))
    || !unique(templates.map(item => item.name.toLowerCase()))) throw new Error("Invalid reference templates");
  return templates;
}

export async function saveReferenceTemplates(templates) {
  await prepareLocalStorage();
  await chrome.storage.local.set({ [REFERENCE_TEMPLATES_KEY]: templates });
}

export async function getReferenceState() {
  await prepareLocalStorage();
  const [local, session] = await Promise.all([
    chrome.storage.local.get(SAVED_PROFILES_KEY), chrome.storage.session.get(REFERENCES_KEY)
  ]);
  const saved = local[SAVED_PROFILES_KEY] === undefined ? [] : validateProfiles(local[SAVED_PROFILES_KEY]);
  const state = session[REFERENCES_KEY];
  if (state === undefined) return { profiles: structuredClone(saved), activeId: saved[0]?.id ?? null, saved, revision: null };
  const profiles = validateProfiles(state?.profiles);
  if (profiles.length ? !profiles.some(profile => profile.id === state.activeId) : state.activeId !== null) {
    throw new Error("Invalid active profile");
  }
  return { profiles, activeId: state.activeId, saved, revision: isId(state.revision) ? state.revision : null };
}

export async function saveReferenceState({ profiles, activeId, saved }, capture, invalidation, canSave) {
  const updates = { [REFERENCES_KEY]: { profiles, activeId, revision: crypto.randomUUID() } };
  if (invalidation) {
    const all = await chrome.storage.session.get(null);
    const changedFields = invalidation.fieldIds ?? (invalidation.fieldId ? [invalidation.fieldId] : null);
    const changed = changedFields && new Set(changedFields);
    const previousActive = all[REFERENCES_KEY] === undefined ? saved?.[0]?.id ?? null : all[REFERENCES_KEY]?.activeId;
    if (previousActive !== activeId) {
      for (const [key, record] of Object.entries(all)) {
        if (key.startsWith(RECORD_PREFIX) && record?.profileId) updates[key] = { ...record, profileId: null };
      }
    }
    for (const [key, stored] of pageEntries(all)) {
      const page = normalizePage(stored);
      if (!page) continue;
      const mapping = page.fieldMapping;
      if (mapping && !changed) {
        delete page.fieldMapping;
        updates[key] = page;
      } else if (mapping && mapping.profileId === invalidation.profileId) {
        const fields = profiles.find(profile => profile.id === mapping.profileId)?.fields;
        const decisions = mapping.decisions.flatMap(item => {
          if (!changed.has(item.referenceId)) return [item];
          const field = fields?.find(field => field.id === item.referenceId);
          return field?.value.trim() ? [{ ...item, referenceName: field.name }] : [];
        });
        const priorResults = mapping.results ?? [];
        const results = priorResults.filter(item => !changed.has(item.referenceId));
        if (decisions.length !== mapping.decisions.length || results.length !== priorResults.length
          || decisions.some((item, index) => item.referenceName !== mapping.decisions[index].referenceName)) {
          page.fieldMapping = { ...mapping, decisions, results };
          updates[key] = page;
        }
      }
      const entries = page.verification?.entries.map(item => {
        if (item.reason === "profile-changed" || item.reason === "field-changed" || item.reason === "exclusions-changed") return item;
        if (changed && (item.profileId !== invalidation.profileId
          || !changed.has(item.fieldId ?? item.suggestedFieldId))) return item;
        return {
          ...item, status: "not-verified", reason: changed ? "field-changed" : "profile-changed",
          position: null
        };
      });
      if (entries?.some((item, index) => item !== page.verification.entries[index])) {
        updates[key] = { ...page, verification: { ...page.verification, entries } };
      }
    }
  }
  if (capture) {
    const key = PAGE_PREFIX + capture.tabId;
    updates[key] = withoutReferenceDraft(updates[key] ?? capture.page);
  }
  if (canSave) {
    const result = canSave();
    if (!(typeof result === "boolean" ? result : await result)) return false;
  }
  await chrome.storage.session.set(updates);
  return true;
}

export function withoutReferenceDraft({ referenceDraft, ...page }) {
  return { ...page, result: null };
}

export async function saveReferenceProfiles(profiles) {
  await prepareLocalStorage();
  return chrome.storage.local.set({ [SAVED_PROFILES_KEY]: profiles });
}

export async function getSavedMappings() {
  await prepareLocalStorage();
  const stored = (await chrome.storage.local.get(SAVED_MAPPINGS_KEY))[SAVED_MAPPINGS_KEY];
  if (stored === undefined) return [];
  if (!Array.isArray(stored) || stored.length > SAVED_MAPPING_LIMIT
    || !stored.every(item => isDigest(item?.key) && Array.isArray(item.fields)
      && item.fields.length > 0 && item.fields.length <= 100
      && item.fields.every(field => isDigest(field?.fieldKey) && isDigest(field.referenceKey)
        && (field.targetVersion === undefined || field.targetVersion === 1))
      && new Set(item.fields.map(field => field.fieldKey)).size === item.fields.length)
    || new Set(stored.map(item => item.key)).size !== stored.length) throw new Error("Invalid saved mappings");
  return stored.map(({ key, fields }) => ({ key, fields: fields.map(({ fieldKey, referenceKey, targetVersion }) =>
    ({ fieldKey, referenceKey, ...(targetVersion === 1 && { targetVersion }) })) }));
}

export async function saveMappings(mappings) {
  await prepareLocalStorage();
  await chrome.storage.local.set({ [SAVED_MAPPINGS_KEY]: mappings });
}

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
  await prepareLocalStorage();
  const stored = (await chrome.storage.local.get(EXCLUSIONS_KEY))[EXCLUSIONS_KEY];
  if (stored === undefined) return [];
  if (Array.isArray(stored) && stored.length <= MAX_EXCLUSIONS && stored.every(isIdentifier)) return stored;
  // A corrupt exclusion list must not silently enable capture.
  throw new Error("Invalid field exclusions");
}

export async function saveExclusions(identifiers) {
  await prepareLocalStorage();
  return chrome.storage.local.set({ [EXCLUSIONS_KEY]: identifiers });
}

export async function getCalculatorEntries() {
  const entries = (await chrome.storage.session.get(CALCULATOR_KEY))[CALCULATOR_KEY];
  if (entries === undefined) return [];
  if (!Array.isArray(entries) || entries.length > CALCULATOR_LIMIT
    || !entries.every(entry => typeof entry?.id === "string" && entry.id && Number.isFinite(entry.value)
      && (entry.included === undefined || typeof entry.included === "boolean")
      && (entry.currency === undefined || (typeof entry.currency === "string" && /^(?:\p{Sc}|[A-Z]{3})$/u.test(entry.currency))))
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
  return normalizePage((await chrome.storage.session.get(key))[key]);
}

function normalizePage(page) {
  if (!page || typeof page.documentId !== "string" || !page.documentId) return null;
  if (page.result !== null && !validResults.has(page.result)) return null;
  const { documentId, result, referenceDraft } = page;
  const normalized = { documentId, result };
  if (isId(referenceDraft?.id) && referenceText(referenceDraft.text) === referenceDraft.text
    && referenceDraft.text?.trim()) normalized.referenceDraft = { id: referenceDraft.id, text: referenceDraft.text };
  const verification = normalizeVerification(page.verification);
  if (verification) normalized.verification = verification;
  const fieldMapping = page.fieldMapping;
  if (isFormId(fieldMapping?.formId) && isId(fieldMapping.profileId)
    && Array.isArray(fieldMapping.decisions) && fieldMapping.decisions.length <= 100
    && fieldMapping.decisions.every(item => isFormId(item?.fieldId) && (item.referenceId === null
      || (isId(item.referenceId) && referenceName(item.referenceName) === item.referenceName
        && typeof item.referenceName === "string"
        && (item.savedTarget === undefined || (item.fromSaved === true && isDigest(item.savedTarget?.referenceKey)
          && (item.savedTarget.targetVersion === undefined || item.savedTarget.targetVersion === 1))))))
    && new Set(fieldMapping.decisions.map(item => item.fieldId)).size === fieldMapping.decisions.length) {
    normalized.fieldMapping = {
      formId: fieldMapping.formId, profileId: fieldMapping.profileId,
      decisions: fieldMapping.decisions.map(({ fieldId, referenceId, referenceName, fromSaved, savedTarget }) =>
        ({ fieldId, referenceId, referenceName, ...(referenceId && fromSaved === true && {
          fromSaved, ...(savedTarget && { savedTarget: {
            referenceKey: savedTarget.referenceKey, ...(savedTarget.targetVersion === 1 && { targetVersion: 1 })
          } })
        }) }))
    };
    if (Array.isArray(fieldMapping.results) && fieldMapping.results.length <= 100) {
      const decisions = new Map(fieldMapping.decisions.map(item => [item.fieldId, item.referenceId]));
      const ids = new Set();
      normalized.fieldMapping.results = fieldMapping.results.filter(item => {
        if (!validMappedResult(item) || decisions.get(item.fieldId) !== item.referenceId || ids.has(item.fieldId)) return false;
        ids.add(item.fieldId);
        return true;
      }).map(({ fieldId, referenceId, expected, actual, status, reason, position, checkedAt }) =>
        ({ fieldId, referenceId, expected, actual, status, reason, position, checkedAt }));
    }
  }
  return normalized;
}

function validMappedResult(item) {
  if (!isFormId(item?.fieldId) || !isId(item.referenceId) || typeof item.expected !== "string"
    || referenceText(item.expected) !== item.expected || !item.expected.trim()
    || !Object.hasOwn(mappedResultReasons, item.reason) || mappedResultReasons[item.reason] !== item.status
    || !Number.isSafeInteger(item.checkedAt) || item.checkedAt <= 0 || item.checkedAt > 8640000000000000) return false;
  if (item.reason === "value-unavailable") return item.actual === null && item.position === null;
  if (typeof item.actual !== "string" || referenceText(item.actual) !== item.actual) return false;
  if (item.reason === "empty-value") return !item.actual.trim() && item.position === null;
  if (!item.actual.trim()) return false;
  return item.reason === "different"
    ? Number.isInteger(item.position) && item.position > 0 && item.position <= 3 * REFERENCE_TEXT_LIMIT + 1
    : item.position === null;
}

function normalizeVerification(verification) {
  if (!verification || !Array.isArray(verification.entries) || verification.entries.length > VERIFICATION_LIMIT
    || typeof verification.ignoreCase !== "boolean" || typeof verification.normalizeWhitespace !== "boolean") return null;
  const { entries, ignoreCase, normalizeWhitespace } = verification;
  if (!entries.every(validVerificationEntry) || new Set(entries.map(item => item.id)).size !== entries.length) return null;
  return {
    ignoreCase, normalizeWhitespace,
    entries: entries.map(({ id, profileId, fieldId, fieldName, actual, expected, reason, status, position, suggestedFieldId }) =>
      ({ id, profileId, fieldId, fieldName, actual, expected, reason, status, position,
        ...(reason === "suggested-field" && { suggestedFieldId }) }))
  };
}

function validVerificationEntry(item) {
  if (!isId(item?.id) || (item.profileId !== null && !isId(item.profileId))
    || referenceText(item.actual) === null || !item.actual.trim()
    || !Object.hasOwn(verificationReasons, item.reason) || verificationReasons[item.reason] !== item.status) return false;

  const hasReference = isId(item.profileId) && isId(item.fieldId)
    && typeof item.fieldName === "string" && referenceName(item.fieldName) === item.fieldName
    && referenceText(item.expected) !== null;
  const hasNoReference = item.fieldId === null && item.fieldName === null && item.expected === null;
  if (!hasReference && !(hasNoReference && item.status === "not-verified")) return false;
  if (item.reason === "suggested-field" && (!hasNoReference || !isId(item.suggestedFieldId))) return false;
  return item.reason === "different"
    ? Number.isInteger(item.position) && item.position > 0 && item.position <= 3 * REFERENCE_TEXT_LIMIT + 1
    : item.position === null;
}

export function setPage(tabId, page) {
  return chrome.storage.session.set({ [PAGE_PREFIX + tabId]: page });
}

export function removePage(tabId) {
  return chrome.storage.session.remove([PAGE_PREFIX + tabId, FORM_PREFIX + tabId]);
}

export function isFormId(value) {
  return typeof value === "string" && /^\d{1,16}$/.test(value);
}

export function isComparisonId(value) {
  return typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
}

const textFieldKinds = new Set(["text", "search", "email", "tel", "url", "number", "textarea"]);
const choiceKinds = new Set(["radio", "select-one", "select-multiple"]);

export function validFormSnapshot(snapshot, { allowUnreadable = false } = {}) {
  if (!Array.isArray(snapshot?.fields) || snapshot.fields.length > 100 || !Number.isSafeInteger(snapshot.skipped)
    || snapshot.skipped < 0) return false;
  const fields = snapshot.fields;
  return fields.every(field => {
    if (typeof field?.label !== "string" || !field.label || field.label.length > 120) return false;
    if (field.kind === "radio" ? typeof field.id !== "string" || !/^r:\d{1,16}(?:,\d{1,16}){0,29}$/.test(field.id)
      : !isFormId(field.id)) return false;
    if (allowUnreadable && field.value === null) {
      return textFieldKinds.has(field.kind) || choiceKinds.has(field.kind) || field.kind === "checkbox";
    }
    if (textFieldKinds.has(field.kind)) return typeof field.value === "string" && field.value.length <= 2000;
    if (field.kind === "checkbox") return typeof field.value === "boolean";
    if (!choiceKinds.has(field.kind) || !Array.isArray(field.value)
      || field.value.length > (field.kind === "select-multiple" ? 30 : 1)) return false;
    return field.value.every(option => isFormId(option?.id) && typeof option.value === "string" && option.value.length <= 2000
      && typeof option.label === "string" && option.label.length <= 120)
      && new Set(field.value.map(option => option.id)).size === field.value.length;
  }) && new Set(fields.map(field => field.id)).size === fields.length
    && fields.reduce((size, field) => size + JSON.stringify(field).length, 0) <= 80000;
}

export async function getFormSession(tabId, documentId) {
  const key = FORM_PREFIX + tabId;
  const state = (await chrome.storage.session.get(key))[key];
  if (!state || state.documentId !== documentId || !isFormId(state.formId) || !validFormSnapshot(state.initial)) return null;
  if (state.initialAt !== undefined && !validCaptureTime(state.initialAt)) return null;
  if (!Array.isArray(state.checkpoints) || state.checkpoints.length > CHECKPOINT_LIMIT
    || !state.checkpoints.every(item => isId(item?.id) && typeof item.name === "string" && referenceName(item.name) === item.name
      && validCaptureTime(item.createdAt)
      && validFormSnapshot(item.snapshot))
    || new Set(state.checkpoints.map(item => item.id)).size !== state.checkpoints.length) return null;
  if (state.comparison !== null && (!state.comparison
    || (state.comparison.targetId == null ? !validFormSnapshot(state.comparison.current)
      : state.comparison.targetId === state.comparison.sourceId
        || !state.checkpoints.some(item => item.id === state.comparison.targetId))
    || (state.comparison.id !== undefined && !isComparisonId(state.comparison.id))
    || (state.comparison.createdAt !== undefined && !validCaptureTime(state.comparison.createdAt))
    || (state.comparison.sourceId !== null && !state.checkpoints.some(item => item.id === state.comparison.sourceId)))) return null;
  return state;
}

function validCaptureTime(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= 8640000000000000;
}

export function setFormSession(tabId, session) {
  return chrome.storage.session.set({ [FORM_PREFIX + tabId]: session });
}

export function removeFormSession(tabId) {
  return chrome.storage.session.remove(FORM_PREFIX + tabId);
}

function pageEntries(entries) {
  return Object.entries(entries).filter(([key, page]) =>
    /^page:\d+$/.test(key) && typeof page?.documentId === "string" && page.documentId);
}

export async function getConnectedDocuments() {
  return pageEntries(await chrome.storage.session.get(null)).map(([key, page]) => ({
    tabId: Number(key.slice(PAGE_PREFIX.length)), documentId: page.documentId
  }));
}

export async function getRecord(tabId) {
  const key = RECORD_PREFIX + tabId;
  return (await chrome.storage.session.get(key))[key] ?? null;
}

export async function startRecord(tabId, page) {
  const all = await chrome.storage.session.get(null);
  const updates = {
    [RECORD_PREFIX + tabId]: { id: crypto.randomUUID(), profileId: null },
    [CALCULATOR_KEY]: [],
    [PAGE_PREFIX + tabId]: { documentId: page.documentId, result: null,
      ...(page.verification && { verification: { ...page.verification, entries: [] } }) },
    [FORM_PREFIX + tabId]: null
  };
  for (const [key, binding] of Object.entries(all)) {
    if (key.startsWith(DETAIL_PREFIX) && binding?.sourceTabId === tabId) updates[key] = null;
  }
  await chrome.storage.session.set(updates);
}

export async function resetPageResults() {
  const updates = {};
  const all = await chrome.storage.session.get(null);
  const formKeys = Object.keys(all).filter(key => key.startsWith(FORM_PREFIX));
  if (formKeys.length) await chrome.storage.session.remove(formKeys);
  for (const [key, stored] of pageEntries(all)) {
    const page = normalizePage(stored);
    if (!page) continue;
    const next = withoutReferenceDraft(page);
    delete next.fieldMapping;
    const entries = page.verification?.entries.map(item => {
      return ["ambiguous", "choose-field", "no-fields", "suggested-field"].includes(item.reason)
        ? { ...item, reason: "exclusions-changed" } : item;
    });
    if (entries) next.verification = { ...page.verification, entries };
    if (page.result !== null || page.referenceDraft || page.fieldMapping
      || entries?.some((item, index) => item !== page.verification.entries[index])) {
      updates[key] = next;
    }
  }
  if (Object.keys(updates).length) await chrome.storage.session.set(updates);
}

export async function clearData(disconnect) {
  await Promise.all(pageEntries(await chrome.storage.session.get(null)).map(([key, page]) =>
    disconnect(Number(key.slice(PAGE_PREFIX.length)), page.documentId)));
  const results = await Promise.allSettled([chrome.storage.session.clear(), chrome.storage.local.clear()]);
  if (results.some(result => result.status === "rejected")) throw new Error("Could not clear extension data");
}

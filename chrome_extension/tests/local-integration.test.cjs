// Run with Node: node tests/local-integration.test.cjs
// Exercises local production functions using fictional records and mocked browser APIs.
async function runLocalIntegrationTests(sources) {
  let checks = 0;
  function assert(condition, message) {
    if (!condition) throw new Error(message);
    checks++;
  }
  const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  function storageArea() {
    let data = {};
    return {
      async get(keys) {
        if (keys == null) return clone(data);
        return Object.fromEntries([keys].flat().filter(key => Object.hasOwn(data, key)).map(key => [key, clone(data[key])]));
      },
      async set(values) { Object.assign(data, clone(values)); },
      async remove(keys) { for (const key of [keys].flat()) delete data[key]; },
      async clear() { data = {}; },
      async setAccessLevel({ accessLevel }) { assert(accessLevel === "TRUSTED_CONTEXTS", "Storage access stays trusted"); }
    };
  }
  let sequence = 0;
  const chrome = { storage: { local: storageArea(), session: storageArea() } };
  // The fallback digest represents an opaque deterministic fixture identity.
  // These tests exercise scope/proof changes, not cryptographic correctness.
  const crypto = {
    randomUUID: () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, "0")}`,
    subtle: globalThis.crypto?.subtle ?? { async digest(_algorithm, bytes) {
      let hash = 2166136261;
      for (const byte of bytes) hash = Math.imul(hash ^ byte, 16777619) >>> 0;
      return Uint32Array.from({ length: 8 }, (_, i) => (hash + i) >>> 0).buffer;
    } }
  };
  const Encoder = globalThis.TextEncoder ?? class { encode(value) { return Uint8Array.from(unescape(encodeURIComponent(value)), char => char.charCodeAt(0)); } };
  const modules = new Map();
  // Imports in these local feature modules are named imports with unique filenames.
  function load(name) {
    if (modules.has(name)) return modules.get(name);
    const source = sources[name];
    if (!source) throw new Error(`Missing source ${name}`);
    const imports = {};
    const body = source.replace(/^import\s*\{([\s\S]*?)\}\s*from\s*["']([^"']+)["'];\s*/gm, (_match, names, path) => {
      const module = load(path.split("/").at(-1));
      for (const item of names.split(",").map(value => value.trim()).filter(Boolean)) {
        const [original, alias = original] = item.split(/\s+as\s+/);
        imports[alias] = module[original];
      }
      return "";
    });
    const exports = [...body.matchAll(/^export\s+(?:async\s+)?(?:function|const|let|class)\s+(\w+)/gm)].map(match => match[1]);
    const env = { chrome, crypto, structuredClone: clone, TextEncoder: Encoder, ...imports };
    const result = new Function(...Object.keys(env), body.replace(/^export /gm, "") + `\nreturn {${exports.join(",")}};`)(...Object.values(env));
    modules.set(name, result);
    return result;
  }
  const storage = load("storage.js"), calculator = load("calculator.js"), references = load("references.js");
  const verification = load("verification.js"), mapping = load("field-mapping.js"), imports = load("reference-import.js");
  const differences = load("form-differences.js"), service = load("ai-service.js");

  for (const [operation, expected] of [["sum", "15"], ["average", "7.5"], ["difference", "5"], ["multiply", "50"], ["divide", "2"], ["percentage", "200%"], ["unit-price", "2"]]) {
    assert(calculator.calculate(operation, [10, 5]).text === expected, `Calculator ${operation}`);
  }
  assert(calculator.parseNumber("-₹1,245.50").value === -1245.5 && calculator.parseNumber("1.234,50").value === 1234.5, "Currency and regional number parsing");
  assert(calculator.calculate("divide", [10, 0]).error === "zero-divisor" && calculator.parseNumber("bad").error === "invalid-number", "Calculator rejects invalid inputs");
  await storage.setCalculatorEntries([{ id: "fixture-entry", value: 10, included: true }]);
  assert((await storage.getCalculatorEntries())[0].value === 10, "Calculator session persistence");
  assert((await storage.getPanelChoices()).section === "calculator", "Default panel section");
  await storage.savePanelChoice(storage.PANEL_SECTION_KEY, "ai");
  await storage.savePanelChoice(storage.CALCULATOR_OPERATION_KEY, "average");
  assert((await storage.getPanelChoices()).section === "ai" && (await storage.getPanelChoices()).operation === "average", "Panel and calculator session choices");
  for (const theme of ["light", "dark", "system"]) assert(await storage.saveTheme(theme) && await storage.getTheme() === theme, `Persist ${theme} theme`);
  assert(await storage.saveQuickActions(false) && !await storage.getQuickActions(), "Quick Actions preference");
  await storage.saveExclusions(storage.parseExclusions("private_field\nprivate_field"));
  assert((await storage.getExclusions()).join() === "private_field", "Exclusion preference deduplication");

  const tabId = 1, documentId = "fixture-document", formId = "10";
  const page = () => storage.getPage(tabId);
  await storage.setPage(tabId, { documentId, result: null });
  const ref = message => references.updateReferences(message);
  assert(await ref({ action: "create", name: "Fictional profile", template: "personal" }) === "ok", "Create canonical Personal Profile");
  let profile = (await references.getReferenceView()).active;
  const profileId = profile.id, fullName = profile.fields.find(field => field.key === "full_name"), city = profile.fields.find(field => field.key === "city");
  assert(profile.fields.length > 1 && fullName && city && profile.fields.every(field => field.value === ""), "Canonical fields start empty");
  assert(await ref({ action: "set-field", profileId, fieldId: fullName.id, name: fullName.name, value: "Fictional Person" }) === "ok", "Set reference field");
  const draft = { ...await page(), referenceDraft: { id: "fixture-draft", text: "Fictional City" } };
  await storage.setPage(tabId, draft);
  assert(await references.updateReferences({ action: "set-field", profileId, fieldId: city.id, name: city.name },
    { text: "Fictional City", tabId, page: draft }) === "ok", "Apply reviewed reference capture");
  assert(!(await page()).referenceDraft && (await references.getReferenceCaptureTarget(profileId, city.id)).value === "Fictional City", "Capture consumes draft and updates intended field");
  assert(await ref({ action: "persist", profileId }) === "ok" && (await references.getReferenceView()).storageStatus === "saved", "Explicit profile persistence");
  assert(await ref({ action: "create", name: "Temporary blank", template: "blank" }) === "ok", "Create blank profile");
  const blankId = (await references.getReferenceView()).active.id;
  assert(await ref({ action: "rename", profileId: blankId, name: "Renamed blank" }) === "ok", "Rename profile");
  assert(await ref({ action: "select", profileId }) === "ok" && await ref({ action: "delete", profileId: blankId }) === "ok", "Switch profiles and delete temporary profile");
  assert((await storage.getReferenceState()).saved.length === 1, "Unpersisted profile does not enter saved profiles");
  const captured = await verification.addVerification(await page(), "Fictional City", ["City"]);
  assert(captured.result === "verification-added" && captured.verification.entries[0].reason === "suggested-field", "Highlight creates an unconfirmed verification suggestion");
  await storage.setPage(tabId, { ...await page(), ...captured });
  const entry = captured.verification.entries[0];
  assert(await verification.updateVerification(await page(), { action: "compare", tabId, documentId, id: entry.id, fieldId: city.id }) === "ok", "Explicit verification comparison");
  assert((await verification.getVerificationView(await page())).entries[0].status === "matched", "Verification compares local values");
  assert(verification.compareReference("00123", "123", {}).status === "mismatched", "Leading-zero comparison remains strict");

  // Mock form reads at the content-script boundary. Structure-only reads omit
  // field values; local preview/detection reads retain their fictional values.
  const formFields = [
    { id: "11", label: "Legal Name", kind: "text", value: "Fictional Person", mapping: { id: "11", name: "legal", htmlId: "legal", locator: "fixture-name", hints: ["Legal Name"], autocomplete: [] }, structure: { label: "Legal Name", group: "Contact Details", required: true } },
    { id: "12", label: "City", kind: "text", value: "Fictional City", mapping: { id: "12", name: "city", htmlId: "city", locator: "fixture-city", hints: ["City"], autocomplete: [] }, structure: { label: "City", group: "Address Details", required: false } }
  ];
  let templateContext = "fixture-template";
  const sendPage = async message => {
    if (message.type === "list-forms") return { status: "ok", forms: [{ id: formId, label: "Fictional form" }] };
    if (message.type === "go-to-form-field") return { status: "ok" };
    const fields = clone(formFields);
    if (message.type === "read-mapping-structure") {
      for (const field of fields) if (!message.readFields?.includes(field.id)) field.value = null;
    }
    return { status: "ok", snapshot: { fields, skipped: 0 }, title: "Contact Form", templateContext, label: "Fictional form" };
  };
  const base = { tabId, documentId, formId, profileId };
  const map = async (action, extra = {}) => mapping.handleFieldMapping(await page(), { ...base, action, ...extra }, sendPage, storage.getExclusions);
  const detected = await map("detect");
  assert(detected.status === "ok" && detected.fields.find(field => field.id === "12").status === "suggested", "Deterministic mapping suggests City");
  assert(detected.fields.find(field => field.id === "11").status === "unmapped", "Uncertain field remains available for AI or manual mapping");
  const structure = await map("structure");
  const prepared = service.prepareMappingMetadata(structure);
  assert(prepared && !prepared.reviewText.includes("Fictional Person") && !prepared.reviewText.includes("Fictional City"), "Real mapping structure projects metadata without actual values");
  const source = [...prepared.sourceIds].find(([, id]) => id === "11")[0];
  const target = [...prepared.targetIds].find(([, id]) => id === fullName.id)[0];
  const suggested = service.validateMappingResponse(JSON.stringify({ mappings: [{ source, target, reason: "Both describe a name." }], unresolved: [] }), prepared.metadata);
  const association = suggested.mappings[0];
  assert((await map("confirm", { fieldId: prepared.sourceIds.get(association.source), referenceId: prepared.targetIds.get(association.target), referenceName: fullName.name, suggestionScope: structure.scope })).status === "ok", "Validated AI suggestion still requires explicit scope-checked confirmation");
  assert((await map("confirm", { fieldId: "12", referenceId: city.id, referenceName: city.name })).status === "ok", "Manual/deterministic mapping confirmation");
  assert((await map("verify-all")).overview.matched === 2, "Verify All compares confirmed mappings locally");
  assert((await map("save", { templateKey: detected.templateKey })).status === "ok", "Save confirmed mapping template");
  assert((await map("reuse", { templateKey: detected.templateKey })).overview.mapped === 2, "Reuse saved mappings");
  assert((await map("locate", { fieldId: "11" })).status === "ok", "Locate mapped field routes to page");

  templateContext = "fixture-import-template";
  const importTarget = { name: "Fictional import", templateId: "personal" };
  const importBase = { tabId, documentId, formId, target: importTarget };
  const importRequest = async (action, extra = {}) => imports.handleReferenceImport(await page(), { ...importBase, action, ...extra }, sendPage, storage.getExclusions, async () => true);
  const importMap = await importRequest("map");
  assert(importMap.status === "ok" && importMap.rows.some(row => row.origin === "suggested"), "Reference Population retains local suggestions");
  const importPrepared = service.prepareMappingMetadata(importMap);
  assert(importPrepared && !importPrepared.reviewText.includes("Fictional Person"), "Reference Population sanitizes metadata");
  const importName = [...importPrepared.targetIds].find(([, id]) => id === "full_name")[0];
  const importSource = [...importPrepared.sourceIds].find(([, id]) => id === "11")[0];
  const importAI = service.validateMappingResponse(JSON.stringify({ mappings: [{ source: importSource, target: importName, reason: "Both describe a name." }], unresolved: [] }), importPrepared.metadata, { allowSharedTargets: false });
  const pair = { id: importPrepared.sourceIds.get(importAI.mappings[0].source), referenceId: importPrepared.targetIds.get(importAI.mappings[0].target) };
  const preview = await importRequest("preview", { scope: importMap.scope, pairs: [pair, { id: "12", referenceId: "city" }] });
  assert(preview.status === "ok" && preview.values[0].value === "Fictional Person", "Reference import reviews locally read values");
  const pairs = preview.values.map(({ id, referenceId, proof }) => ({ id, referenceId, proof }));
  assert((await importRequest("apply", { scope: importMap.scope, pairs: [{ ...pairs[0] }, { ...pairs[1], referenceId: pairs[0].referenceId }] })).status === "invalid-selection", "Population rejects duplicate target selection");
  formFields[0].value = "Changed fictional value";
  assert((await importRequest("apply", { scope: importMap.scope, pairs })).status === "values-changed", "Import refuses stale preview values");
  formFields[0].value = "Fictional Person";
  assert((await importRequest("apply", { scope: importMap.scope, pairs })).status === "ok", "Confirmed import applies local values");
  assert((await references.getReferenceView()).active.fields.find(field => field.key === "full_name").value === "Fictional Person", "Imported profile stores local value");
  assert((await references.getReferenceView()).storageStatus === "temporary", "Population does not persist automatically");

  const updateDifference = async (action, extra = {}) => differences.updateFormDifferences(await page(), { ...base, action, ...extra }, sendPage, storage.getExclusions);
  assert(await updateDifference("initial") === "ok", "Capture initial form snapshot");
  formFields[0].value = "Changed fictional value";
  assert(await updateDifference("checkpoint", { name: "Changed" }) === "ok", "Create first checkpoint");
  formFields[0].value = "";
  assert(await updateDifference("checkpoint", { name: "Cleared" }) === "ok", "Create second checkpoint");
  const session = await storage.getFormSession(tabId, documentId);
  assert(await updateDifference("compare", { checkpointId: session.checkpoints[0].id, targetId: session.checkpoints[1].id }) === "ok", "Compare two checkpoints");
  const compared = differences.comparisonView(await storage.getFormSession(tabId, documentId), true);
  assert(compared.changeCount === 1 && compared.rows.some(row => row.status === "Cleared"), "Detailed comparison classifies cleared fields");
  assert(!await storage.getFormSession(2, documentId) && !await storage.getFormSession(tabId, "other-document"), "Snapshots isolated by tab and document");
  assert((await differences.formCopy({ type: "form-copy", formId }, sendPage, storage.getExclusions)).text.includes("Fictional City"), "Create local pre-submission copy");
  assert(await updateDifference("delete", { checkpointId: session.checkpoints[1].id }) === "ok" && !(await storage.getFormSession(tabId, documentId)).comparison, "Deleting compared checkpoint clears stale result");

  // Exercise production selection collection and sensitive field exclusion with
  // controlled rectangles and native-like input fields (no real browser layout).
  const content = sources["content.js"];
  const segment = (start, end) => content.slice(content.indexOf(start), content.indexOf(end));
  const rect = { left: 10, top: 10, right: 30, bottom: 30, width: 20, height: 20 };
  const box = { left: 0, top: 0, right: 40, bottom: 40 };
  const style = { display: "block", visibility: "visible", opacity: "1", contentVisibility: "visible", overflowX: "visible", overflowY: "visible", getPropertyValue: () => "" };
  const nodeFilter = { SHOW_ELEMENT: 1, SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 };
  const document = { documentElement: { clientWidth: 100, clientHeight: 100 }, createRange: () => ({}), getElementById: () => null,
    createTreeWalker(root, _whatToShow, filter) {
      let index = 0;
      return { currentNode: root, nextNode() {
        while (index < root.children.length) {
          const node = root.children[index++];
          if (filter.acceptNode(node) === nodeFilter.FILTER_ACCEPT) { this.currentNode = node; return node; }
        }
        return null;
      } };
    } };
  const selection = new Function("document", "getComputedStyle", "NodeFilter", "Node", segment("  const fieldSelector", "  function selectionField") + segment("  function readFormValue", "  function visibleField") + segment("  function intersect", "  function blockSelectionEvent") + "\nreturn { selectionCandidates, isExcludedField };")(document, () => style, nodeFilter, { TEXT_NODE: 3 });
  const field = (type, name, value, attributes = {}) => ({ type, id: name, value, localName: "input", parentElement: null,
    matches: selector => selector === "input" || selector === "input, textarea, select", closest: () => null,
    getAttribute: name => attributes[name] ?? null, getClientRects: () => [rect] });
  const select = (element, region, exclusions = new Set()) => selection.selectionCandidates(element, region, exclusions, { includeFieldHint: false });
  const selected = select(field("number", "quantity", "25"), box);
  assert(selected.candidates[0].value === "25" && calculator.capturedNumbers(selected.candidates)[0].value === 25, "Rectangle captures eligible field and feeds calculator");
  assert(select(field("number", "quantity", "25"), { left: 40, top: 40, right: 50, bottom: 50 }).candidates.length === 0, "Rectangle excludes nonintersecting field");
  assert(select(field("text", "customer", "private", { autocomplete: "one-time-code" }), box).candidates.length === 0, "Rectangle excludes credential autocomplete");
  assert(select(field("password", "secret", "fictional"), box).candidates.length === 0, "Rectangle excludes password type");
  assert(select(field("text", "private_field", "fictional"), box, new Set(await storage.getExclusions())).candidates.length === 0, "Rectangle respects user exclusion");
  const root = { localName: "div", parentElement: null, matches: () => false, children: [field("number", "quantity", "25"), field("number", "price", "75"), field("password", "secret", "fictional")] };
  for (const child of root.children) child.parentElement = root;
  const region = select(root, box);
  assert(calculator.capturedNumbers(region.candidates).map(item => item.value).join() === "25,75", "Shared rectangle collects multiple eligible fields and skips sensitive controls");
  const validateSelection = new Function("referenceText", sources["background.js"].slice(sources["background.js"].indexOf("function validatedSelection("), sources["background.js"].indexOf("chrome.runtime.onConnect.addListener")) + "\nreturn validatedSelection;")(storage.referenceText);
  assert(validateSelection({ status: "captured", ...selected }).status === "captured", "Worker accepts valid selection response");
  assert(validateSelection({ status: "captured", limited: false, candidates: [{ kind: "field", fieldType: "password", value: "fictional" }] }).status === "unavailable", "Worker rejects unsupported captured field");
  await storage.setPage(2, { documentId: "other-document", result: null });
  await storage.startRecord(tabId, await page());
  assert((await storage.getCalculatorEntries()).length === 0 && !await storage.getFormSession(tabId, documentId) && (await storage.getPage(2)).documentId === "other-document", "New Record resets work only in intended session boundaries");
  await chrome.storage.session.clear();
  const restarted = await references.getReferenceView();
  assert(restarted.profiles.length === 1 && restarted.active.id === profileId && restarted.storageStatus === "saved", "Saved profile survives simulated browser restart, temporary profile does not");
  assert((await storage.getPanelChoices()).section === "calculator" && await storage.getTheme() === "system" && (await storage.getCalculatorEntries()).length === 0, "Session choices and calculator reset while local theme persists");
  return checks;
}

if (typeof require === "function") {
  const fs = require("node:fs"), path = require("node:path");
  const files = ["storage.js", "ai-service.js", "content.js", "background.js", ...["reference-schema", "reference-templates", "references", "calculator", "verification", "field-mapping", "reference-import", "form-differences"].map(name => `features/${name}.js`)];
  runLocalIntegrationTests(Object.fromEntries(files.map(file => [path.basename(file), fs.readFileSync(path.join(__dirname, "..", file), "utf8")])))
    .then(count => console.log(`${count} mocked local integration checks passed.`))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}

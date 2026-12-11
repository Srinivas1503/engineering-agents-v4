(() => {
  if (globalThis.formHelperPageInstalled) return;
  globalThis.formHelperPageInstalled = true;

  const fieldSelector = "input, textarea, select";
  const editableSelector = "[contenteditable], [role='textbox']";
  const ignoredLabelSelector = "input, textarea, select, button, script, style, " + editableSelector;
  const inputTypes = new Set(["text", "search", "email", "tel", "url", "number", "checkbox", "radio"]);
  const sensitiveWords = /\b(password|passwd|passcode|pwd|otp|totp|pin|cvc|cvv|ccv|csc|cid|one time (code|password)|(?:verification|authentication|security|2fa|mfa) code|credit card|debit card|payment card|(?:card|cc) (number|num|no|holder|name|exp|expiry|expiration|code|pin|verification value)|cardholder|cardnumber|ccnumber|ccnum|ccno|pan)\d*\b/i;
  const noCustomExclusions = new Set();
  let connectedUrl;
  let context;
  const elementIds = new WeakMap();
  let nextElementId = 0;

  function isMasked(element) {
    if (!element) return false;
    const masking = getComputedStyle(element).getPropertyValue("-webkit-text-security");
    return Boolean(masking && masking !== "none");
  }

  // Read label metadata without looking at field values or file contents.
  function labelText(element) {
    if (element.matches(ignoredLabelSelector)) return "";
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
        return node.matches(ignoredLabelSelector)
          ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
      }
    });
    let text = "";
    while (text.length < 300 && walker.nextNode()) {
      text += " " + walker.currentNode.nodeValue.slice(0, 300 - text.length);
    }
    return text;
  }

  function fieldLabels(field) {
    const labels = [field.getAttribute("aria-label") || ""];
    for (const label of field.labels || []) labels.push(labelText(label));
    for (const id of (field.getAttribute("aria-labelledby") || "").split(/\s+/)) {
      const label = id && document.getElementById(id);
      if (label) labels.push(labelText(label));
    }
    return labels;
  }

  function isExcludedField(field, excludedIdentifiers) {
    if (!field?.matches(fieldSelector)) return true;
    if (field.matches("input") && !inputTypes.has(field.type)) return true;
    if (fieldIdentifiers(field).some(id => excludedIdentifiers.has(id))) return true;
    if (isMasked(field)) return true;

    const autocomplete = (field.getAttribute("autocomplete") || "").toLowerCase().split(/\s+/);
    if (autocomplete.some(token => token.startsWith("cc-")
      || ["username", "current-password", "new-password", "one-time-code"].includes(token))) return true;

    const metadata = ["id", "name", "placeholder", "title"].map(attribute => field.getAttribute(attribute) || "");
    metadata.push(...fieldLabels(field));
    return metadata.some(text => sensitiveWords.test(text
      .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
      .replace(/([a-z\d])([A-Z])/g, "$1 $2")
      .replace(/[^\p{L}\p{N}]+/gu, " ")));
  }

  function fieldIdentifiers(field) {
    return [field.id, field.getAttribute("name")].filter(Boolean);
  }

  function selectionField(source) {
    return source.field ?? source.node?.parentElement?.closest("label")?.control ?? null;
  }

  function selectionSource(target) {
    if (!target?.isConnected || target.getRootNode() !== document
      || target.closest(editableSelector)) return null;

    const field = target.closest(fieldSelector);
    if (field) return { field, start: field.selectionStart, end: field.selectionEnd };

    const selection = document.getSelection();
    if (selection?.rangeCount !== 1 || selection.isCollapsed) return null;
    const range = selection.getRangeAt(0);
    const node = range.startContainer;
    if (node !== range.endContainer || node.nodeType !== Node.TEXT_NODE
      || node.getRootNode() !== document || !target.contains(node)
      || node.parentElement?.closest(fieldSelector + ", " + editableSelector)) return null;
    return { node, start: range.startOffset, end: range.endOffset };
  }

  function rememberContext(event) {
    if (!event.isTrusted) return;
    const target = event.composedPath()[0];
    const source = target instanceof Element ? selectionSource(target) : null;
    context = null;
    if (!source) return;
    const field = selectionField(source);
    context = {
      target, source, field, url: location.href, time: performance.now(),
      identifiers: field ? fieldIdentifiers(field) : [],
      excluded: (field && isExcludedField(field, noCustomExclusions)) || isMasked(source.node?.parentElement)
    };
  }

  function checkSelection(pageUrl, identifiers, maxLength, includeHints) {
    const observed = context;
    context = null;
    if (!Array.isArray(identifiers) || identifiers.some(id => typeof id !== "string")
      || pageUrl !== location.href || !observed?.source || observed.url !== pageUrl
      || performance.now() - observed.time > 60000) {
      return { result: "unknown" };
    }

    const source = selectionSource(observed.target);
    if (!source) return { result: "unknown" };
    const exclusions = new Set(identifiers);
    const field = selectionField(source);
    if (field !== observed.field) return { result: "unknown" };
    if (observed.excluded || observed.identifiers.some(id => exclusions.has(id))) return { result: "excluded" };
    if (source.field) {
      if (isExcludedField(field, exclusions)) return { result: "excluded" };
      if (document.activeElement !== field || !Number.isInteger(source.start) || !Number.isInteger(source.end)
        || source.end <= source.start || source.start !== observed.source.start
        || source.end !== observed.source.end) return { result: "unknown" };
      return selectionReply("field", source, maxLength, includeHints);
    }

    if (source.node !== observed.source.node || source.start !== observed.source.start
      || source.end !== observed.source.end) return { result: "unknown" };
    const element = source.node.parentElement;
    if (isMasked(element) || (field && isExcludedField(field, exclusions))) return { result: "excluded" };
    return selectionReply("page-text", source, maxLength, includeHints, field);
  }

  function selectionReply(result, { field, node, start, end }, maxLength, includeHints, labeledField) {
    if (!Number.isInteger(maxLength) || maxLength <= 0 || end - start > maxLength) return { result };
    const text = field ? field.value.slice(start, end) : node.substringData(start, end - start);
    if (!includeHints) return { result, text };
    const control = field || labeledField;
    const prefix = !control && start > 0 && start <= 100 ? node.substringData(0, start) : "";
    const nearby = /^\s*([\p{L}][\p{L}\p{N} _.-]*)\s*:\s*$/u.exec(prefix)?.[1];
    const hints = control ? [control.getAttribute("name") || "", ...fieldLabels(control)] : [nearby ?? ""];
    const distinct = [...new Set(hints.map(hint => hint.trim()).filter(Boolean))];
    // A truncated hint list could hide a conflicting reference field.
    return { result, text, hints: distinct.length <= 10 && distinct.every(hint => hint.length <= 100) ? distinct : [] };
  }

  function elementId(element, signature = "") {
    const existing = elementIds.get(element);
    if (existing?.signature === signature) return existing.id;
    const id = String(++nextElementId);
    elementIds.set(element, { signature, id });
    return id;
  }

  function formId(form) {
    return elementId(form, JSON.stringify([form.id, form.getAttribute("name"), form.getAttribute("action")]));
  }

  function formLabel(form, index) {
    const name = [form.getAttribute("aria-label"), form.getAttribute("name"), form.id]
      .find(value => value?.trim())?.trim().slice(0, 100);
    return name ? `${index + 1}. ${name}` : `Form ${index + 1}`;
  }

  function fieldLabel(field, fallback) {
    return [...fieldLabels(field), field.getAttribute("name"), field.id]
      .find(label => label?.trim())?.trim().slice(0, 120) || fallback;
  }

  function fieldSources(form) {
    const fields = [];
    const radios = new Map();
    const owner = formId(form);
    for (const field of form.elements) {
      if (field.form !== form || !field.matches(fieldSelector)) continue;
      const kind = field.type;
      if (!inputTypes.has(kind) && !["textarea", "select-one", "select-multiple"].includes(kind)) continue;
      const id = elementId(field, JSON.stringify([owner, kind, field.id, field.getAttribute("name")]));
      if (kind === "radio") {
        const key = field.name ? `name:${field.name}` : `field:${id}`;
        if (!radios.has(key)) radios.set(key, []);
        radios.get(key).push({ field, id });
      } else {
        fields.push({ id, kind, controls: [field] });
      }
    }
    for (const group of radios.values()) {
      const id = group.length > 30 ? null : "r:" + group.map(item => item.id).sort().join(",");
      fields.push({ id, kind: "radio", controls: group.map(item => item.field) });
    }
    return fields;
  }

  function isPlaceholder(field, option) {
    if (field.type !== "select-one" || option.value !== "") return false;
    return option.disabled || !option.label.trim()
      || (field.required && field.size <= 1 && field.options[0] === option && option.parentElement === field);
  }

  function readFormValue({ controls: [field, ...others], kind }) {
    if (kind === "number" && field.validity?.badInput) return null;
    if (kind === "checkbox") return field.checked;
    if (kind === "radio") {
      const selected = [field, ...others].filter(option => option.checked);
      if (selected.length > 1) return null;
      return selected.map(option => ({ id: elementIds.get(option).id, value: option.value, label: fieldLabel(option, "") }));
    }
    if (kind === "select-one" || kind === "select-multiple") {
      if (field.selectedOptions.length > 30) return null;
      return Array.from(field.selectedOptions)
        .filter(option => !isPlaceholder(field, option))
        .map(option => ({ id: elementId(option), value: option.value, label: option.label.slice(0, 120) }));
    }
    return field.value;
  }

  function handleFormMessage(message) {
    if (connectedUrl !== location.href) {
      disconnect();
      return { status: "form-unavailable" };
    }
    const forms = Array.from(document.forms);
    if (message.type === "list-forms") {
      return { status: "ok", forms: forms.map((form, index) => ({ id: formId(form), label: formLabel(form, index) })) };
    }
    if (typeof message.formId !== "string" || !Array.isArray(message.exclusions)
      || message.exclusions.some(id => typeof id !== "string")) return { status: "form-unavailable" };
    const form = forms.find(item => formId(item) === message.formId);
    if (!form?.isConnected) return { status: "form-unavailable" };
    const exclusions = new Set(message.exclusions);
    const fields = fieldSources(form);
    const excluded = source => source.controls.some(control => isExcludedField(control, exclusions));
    if (message.type === "go-to-form-field") {
      const source = fields.find(item => item.id === message.fieldId);
      if (!source?.id || excluded(source)) return { status: "field-unavailable" };
      const field = source.controls.find(control => control.isConnected && control.getClientRects().length
        && !["hidden", "collapse"].includes(getComputedStyle(control).visibility));
      if (!field) return { status: "field-unavailable" };
      field.scrollIntoView({ block: "center" });
      return { status: "ok" };
    }
    const snapshot = { fields: [], skipped: 0 };
    let size = 0;
    for (const source of fields) {
      if (excluded(source)) continue;
      if (!source.id || snapshot.fields.length >= 100) {
        snapshot.skipped++;
        continue;
      }
      const value = readFormValue(source);
      if (value === null || (typeof value === "string" && value.length > 2000)
        || (Array.isArray(value) && (value.length > 30 || value.some(option => option.value.length > 2000)))) {
        snapshot.skipped++;
        continue;
      }
      const [field] = source.controls;
      const legend = source.kind === "radio" && field.closest("fieldset")?.querySelector("legend");
      const label = (legend && labelText(legend).trim().slice(0, 120))
        || (source.kind === "radio" && field.name?.slice(0, 120))
        || fieldLabel(field, `Field ${snapshot.fields.length + 1}`);
      const record = { id: source.id, kind: source.kind, label, value };
      const length = JSON.stringify(record).length;
      if (size + length > 80000) {
        snapshot.skipped++;
        continue;
      }
      size += length;
      snapshot.fields.push(record);
    }
    return { status: "ok", snapshot };
  }

  function disconnect() {
    connectedUrl = undefined;
    context = null;
    document.removeEventListener("contextmenu", rememberContext, true);
    window.removeEventListener("pagehide", disconnect);
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || sender.tab) return;
    if (message?.expiresAt !== undefined && (!Number.isFinite(message.expiresAt) || Date.now() >= message.expiresAt)) {
      respond({ status: "timeout" });
      return;
    }
    switch (message?.type) {
      case "connect":
        if (connectedUrl === location.href) context = null;
        else {
          disconnect();
          connectedUrl = location.href;
          document.addEventListener("contextmenu", rememberContext, true);
          window.addEventListener("pagehide", disconnect, { once: true });
        }
        respond({ status: "connected" });
        break;
      case "disconnect":
        disconnect();
        respond({ status: "disconnected" });
        break;
      case "page-status":
        if (connectedUrl !== location.href) disconnect();
        respond({ status: connectedUrl ? "connected" : "disconnected" });
        break;
      case "read-selection":
        if (connectedUrl !== location.href) disconnect();
        respond(checkSelection(message.pageUrl, message.exclusions, message.maxLength, message.includeHints === true));
        break;
      case "list-forms":
      case "read-form":
      case "go-to-form-field":
        respond(handleFormMessage(message));
        break;
    }
  });
})();

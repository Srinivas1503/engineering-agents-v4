(() => {
  if (globalThis.formHelperPageInstalled) return;
  globalThis.formHelperPageInstalled = true;

  const fieldSelector = "input, textarea, select";
  const editableSelector = "[contenteditable], [role='textbox']";
  const ignoredLabelSelector = "input, textarea, select, button, script, style, " + editableSelector;
  const inputTypes = new Set(["text", "search", "email", "tel", "url", "number", "checkbox", "radio"]);
  const sensitiveWords = /\b(password|passwd|passcode|pwd|otp|totp|pin|(?:cvc|cvv|ccv)2?|csc|cid|one time (code|password)|(?:verification|authentication|security|2fa|mfa) code|credit card|debit card|payment card|(?:card|cc) (number|num|no|holder|name|exp|expiry|expiration|code|pin|verification value)|cardholder|cardnumber|ccnumber|ccnum|ccno|pan)\b/i;
  let connectedUrl;
  let context;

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
    if ([field.id, field.getAttribute("name")].some(id => id && excludedIdentifiers.has(id))) return true;
    if (isMasked(field)) return true;

    const autocomplete = (field.getAttribute("autocomplete") || "").toLowerCase().split(/\s+/);
    if (autocomplete.some(token => token.startsWith("cc-")
      || ["current-password", "new-password", "one-time-code"].includes(token))) return true;

    const metadata = ["id", "name", "placeholder", "title"].map(attribute => field.getAttribute(attribute) || "");
    metadata.push(...fieldLabels(field));
    return metadata.some(text => sensitiveWords.test(text
      .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
      .replace(/([a-z\d])([A-Z])/g, "$1 $2")
      .replace(/[^\p{L}\p{N}]+/gu, " ")));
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
    context = target instanceof Element
      ? { target, source: selectionSource(target), url: location.href, time: performance.now() }
      : null;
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
    if (source.field) {
      const field = source.field;
      if (field !== observed.source.field) return { result: "unknown" };
      if (isExcludedField(field, exclusions)) return { result: "excluded" };
      if (document.activeElement !== field || !Number.isInteger(source.start) || !Number.isInteger(source.end)
        || source.end <= source.start || source.start !== observed.source.start
        || source.end !== observed.source.end) return { result: "unknown" };
      return selectionReply("field", source, maxLength, includeHints);
    }

    if (source.node !== observed.source.node || source.start !== observed.source.start
      || source.end !== observed.source.end) return { result: "unknown" };
    const element = source.node.parentElement;
    const labeledField = element?.closest("label")?.control;
    if (isMasked(element) || (labeledField && isExcludedField(labeledField, exclusions))) return { result: "excluded" };
    return selectionReply("page-text", source, maxLength, includeHints, labeledField);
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

  function disconnect() {
    connectedUrl = undefined;
    context = null;
    document.removeEventListener("contextmenu", rememberContext, true);
    window.removeEventListener("pagehide", disconnect);
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || sender.tab) return;
    switch (message?.type) {
      case "connect":
        disconnect();
        connectedUrl = location.href;
        document.addEventListener("contextmenu", rememberContext, true);
        window.addEventListener("pagehide", disconnect, { once: true });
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
    }
  });
})();

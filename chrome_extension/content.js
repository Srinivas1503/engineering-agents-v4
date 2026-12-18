(() => {
  if (globalThis.formHelperPageInstalled) return;
  globalThis.formHelperPageInstalled = true;

  const fieldSelector = "input, textarea, select";
  const editableSelector = "[contenteditable], [role='textbox']";
  const ignoredLabelSelector = "input, textarea, select, button, script, style, " + editableSelector;
  const inputTypes = new Set(["text", "search", "email", "tel", "url", "number", "checkbox", "radio"]);
  const sensitiveWords = /\b(password|passwd|passcode|pwd|otp|totp|cvc|cvv|ccv|csc|cid|one time (code|password)|(?:verification|authentication|security|2fa|mfa) code|credit card|debit card|payment card|(?:card|cc) (number|num|no|holder|name|exp|expiry|expiration|code|pin|verification value)|(?:security|payment|login|bank|atm|account|access|device) pin|cardholder|cardnumber|ccnumber|ccnum|ccno|pan)\d*\b/i;
  const credentialWords = /\b(?:(?:api|private|secret|access) key|(?:access|auth|authentication|authorization|bearer|csrf|refresh|session) token|session id|client secret|security (?:question|answer))\d*\b/i;
  const noCustomExclusions = new Set();
  let connectedUrl;
  let context;
  const elementIds = new WeakMap();
  const mappingIds = new WeakMap();
  let nextElementId = 0;
  let stopSelection;
  let quickActions;
  let nextQuickActionId = 0;
  let clearFieldHighlight;

  function isMasked(element, style = element && getComputedStyle(element)) {
    if (!element) return false;
    const masking = style.getPropertyValue("-webkit-text-security");
    return Boolean(masking && masking !== "none");
  }

  function hasMaskedAncestor(element) {
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      if (isMasked(parent)) return true;
    }
    return false;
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

  function fieldsetLegend(field) {
    return field.closest("fieldset")?.querySelector(":scope > legend");
  }

  function normalizedFieldLabel(text) {
    return text.replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
      .replace(/([a-z\d])([A-Z])/g, "$1 $2")
      .replace(/[^\p{L}\p{N}]+/gu, " ");
  }

  function isExcludedField(field, excludedIdentifiers) {
    if (!field?.matches(fieldSelector)) return true;
    if (field.matches("input") && !inputTypes.has(field.type)) return true;
    if (fieldIdentifiers(field).some(id => excludedIdentifiers.has(id))) return true;
    if (isMasked(field) || hasMaskedAncestor(field)) return true;

    const autocomplete = (field.getAttribute("autocomplete") || "").toLowerCase().split(/\s+/);
    if (autocomplete.some(token => token.startsWith("cc-")
      || ["username", "current-password", "new-password", "one-time-code", "webauthn"].includes(token))) return true;

    const sensitive = text => sensitiveWords.test(text) || credentialWords.test(text);
    const legend = fieldsetLegend(field);
    if (legend && sensitive(normalizedFieldLabel(labelText(legend)))) return true;
    const metadata = ["id", "name", "placeholder", "title"].map(attribute => field.getAttribute(attribute) || "");
    metadata.push(...fieldLabels(field));
    const normalized = metadata.map(normalizedFieldLabel);
    const postal = autocomplete.includes("postal-code")
      || normalized.some(text => /\b(?:postal code|zip code|postcode|pin zip code)\b/i.test(text));
    const pin = normalized.some(text => /\bpin\d*\b/i.test(text));
    const credentialContext = /\b(?:security|payment|login|bank|atm|account|access|device|card|credential|verification|authentication)\b/i;
    return normalized.some(sensitive)
      || (pin && (!postal || normalized.some(text => credentialContext.test(text))));
  }

  function fieldIdentifiers(field) {
    return [field.id, field.getAttribute("name")].filter(Boolean);
  }

  function selectionField(source) {
    return source.field ?? source.node?.parentElement?.closest("label")?.control ?? null;
  }

  function selectionElement(source) {
    return source.field ?? source.node.parentElement;
  }

  function eligibleHighlight(source, field, exclusions) {
    const element = selectionElement(source);
    if (!element?.isConnected || element.getRootNode() !== document
      || element.closest("[hidden], [data-form-helper-ui], " + editableSelector)
      || getComputedStyle(element).visibility !== "visible"
      || element.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false) return false;
    if (source.field) return !isExcludedField(field, exclusions);
    return !(field && isExcludedField(field, exclusions)) && !isMasked(element) && !hasMaskedAncestor(element);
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
      excluded: !eligibleHighlight(source, field, noCustomExclusions)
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
    if (observed.excluded || observed.identifiers.some(id => exclusions.has(id))
      || !eligibleHighlight(source, field, exclusions)) return { result: "excluded" };
    if (source.field) {
      if (document.activeElement !== field || !Number.isInteger(source.start) || !Number.isInteger(source.end)
        || source.end <= source.start || source.start !== observed.source.start
        || source.end !== observed.source.end) return { result: "unknown" };
      return selectionReply("field", source, maxLength, includeHints);
    }

    if (source.node !== observed.source.node || source.start !== observed.source.start
      || source.end !== observed.source.end) return { result: "unknown" };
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

  function configureQuickActions(identifiers) {
    quickActions?.dispose();
    quickActions = connectedUrl === location.href && Array.isArray(identifiers)
      && identifiers.length <= 100 && identifiers.every(id => typeof id === "string" && id.length <= 100)
      ? setupQuickActions(new Set(identifiers)) : undefined;
  }

  function setupQuickActions(exclusions) {
    const textLimit = 1500;
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    const viewport = window.visualViewport;
    const style = new CSSStyleSheet();
    style.replaceSync(`
      :host::before, :host::after { content: none !important; }
      div { display: flex; flex-wrap: wrap; gap: 2px; padding: 3px; border-radius: 7px;
        background: #20242e; color: white; box-shadow: 0 1px 5px #0007; }
      button { display: grid; place-items: center; width: 30px; height: 30px; padding: 0;
        color: inherit; background: transparent; border: 1px solid transparent; border-radius: 4px; cursor: pointer; }
      button:hover, button:focus-visible { background: #424a5e; border-color: currentColor; }
      svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.6; }
    `);
    let host;
    let buttonListeners;
    let selected;
    let showFrame;
    let pointerStart;

    function dismiss() {
      if (showFrame !== undefined) {
        cancelAnimationFrame(showFrame);
        showFrame = undefined;
      }
      pointerStart = undefined;
      selected = undefined;
      buttonListeners?.abort();
      buttonListeners = undefined;
      host?.remove();
      host = undefined;
    }

    function currentSelection(record, rules, maxLength, includeHints) {
      if (document.hidden || connectedUrl !== location.href || stopSelection || !host?.isConnected) {
        return { result: "unknown" };
      }
      const { source, control, identifiers, text } = record;
      const current = selectionSource(selectionElement(source));
      if (!current || current.field !== source.field || current.node !== source.node
        || current.start !== source.start || current.end !== source.end || selectionField(current) !== control
        || (source.field && document.activeElement !== source.field && document.activeElement !== host)) {
        return { result: "unknown" };
      }
      if (identifiers.some(id => rules.has(id)) || !eligibleHighlight(current, control, rules)) return { result: "excluded" };
      const type = current.field ? "field" : "page-text";
      const fits = text.length <= maxLength;
      const value = selectionReply(type, current, textLimit, includeHints && fits, control);
      if (value.text !== text) return { result: "unknown" };
      return fits ? value : { result: type };
    }

    function scheduleShow(event, target, startTarget) {
      if (!event.isTrusted || stopSelection || event.composedPath().includes(host)) return;
      // Let Chrome finish updating the native range or field offsets first.
      if (showFrame !== undefined) cancelAnimationFrame(showFrame);
      showFrame = requestAnimationFrame(() => {
        showFrame = undefined;
        show(target, startTarget);
      });
    }

    function show(target, startTarget) {
      if (stopSelection || document.hidden) return;
      dismiss();
      if (connectedUrl !== location.href) {
        disconnect();
        return;
      }
      const source = highlightedSource(target) ?? highlightedSource(startTarget);
      if (!source) return;
      const control = selectionField(source);
      if ((source.field && source.field !== document.activeElement) || !eligibleHighlight(source, control, exclusions)) return;
      const { text } = selectionReply(source.field ? "field" : "page-text", source, textLimit);
      if (!text?.trim()) return;
      const box = source.field ? source.field.getBoundingClientRect()
        : document.getSelection().getRangeAt(0).getBoundingClientRect();
      const left = viewport?.offsetLeft ?? 0;
      const top = viewport?.offsetTop ?? 0;
      const right = left + (viewport?.width ?? document.documentElement.clientWidth);
      const bottom = top + (viewport?.height ?? document.documentElement.clientHeight);
      const anchor = intersect(box, { left, top, right, bottom });
      if (!anchor) return;

      host = document.createElement("div");
      host.setAttribute("data-form-helper-ui", "");
      for (const [key, value] of Object.entries({
        all: "initial", position: "fixed", top: "0", left: "0", display: "block",
        "max-width": Math.floor(right - left) + "px", "z-index": "2147483647",
        "pointer-events": "auto", "user-select": "none"
      })) host.style.setProperty(key, value, "important");
      const shadow = host.attachShadow({ mode: "closed" });
      shadow.adoptedStyleSheets = [style];
      const bar = document.createElement("div");
      bar.setAttribute("role", "group");
      bar.setAttribute("aria-label", "Form Helper quick actions");
      buttonListeners = new AbortController();
      for (const [action, label, path] of [
        ["add-to-calculator", "Add to Calculator", "M5 2h14v20H5zM8 6h8M8 11h3m2 0h3m-8 4h3m2 0h3m-8 4h3m2 0h3"],
        ["save-reference", "Save as Reference", "M6 3h12v18l-6-4-6 4z"],
        ["verify-reference", "Verify Against Reference", "M3 12l6 6L21 6"],
        ["copy", "Copy", "M8 8h12v13H8zM16 8V3H4v13h4"]
      ]) {
        const button = document.createElement("button");
        button.type = "button";
        button.title = label;
        button.setAttribute("aria-label", label);
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("aria-hidden", "true");
        const icon = document.createElementNS(svg.namespaceURI, "path");
        icon.setAttribute("d", path);
        svg.append(icon);
        button.append(svg);
        button.addEventListener("click", event => activate(event, action), { signal: buttonListeners.signal });
        bar.append(button);
      }
      shadow.append(bar);
      document.documentElement.append(host);
      const menu = host.getBoundingClientRect();
      if (!menu.width || !menu.height || menu.width > right - left || menu.height > bottom - top) {
        dismiss();
        return;
      }
      const x = Math.min(anchor.left, right - menu.width);
      const spaceBelow = bottom - anchor.bottom;
      const spaceAbove = anchor.top - top;
      const y = spaceBelow >= menu.height + 6 || spaceBelow >= spaceAbove
        ? Math.min(anchor.bottom + 6, bottom - menu.height)
        : Math.max(anchor.top - menu.height - 6, top);
      host.style.setProperty("left", x + "px", "important");
      host.style.setProperty("top", y + "px", "important");
      selected = { source, control, text, firstButton: bar.firstElementChild, identifiers: control ? fieldIdentifiers(control) : [] };
    }

    function highlightedSource(target) {
      const source = target instanceof Element && selectionSource(target);
      return source && Number.isInteger(source.start) && Number.isInteger(source.end) && source.start < source.end
        ? source : null;
    }

    async function activate(event, action) {
      event.stopPropagation();
      if (!event.isTrusted || !selected || selected.pending) return;
      const record = selected;
      if (currentSelection(record, exclusions, textLimit).text === undefined) {
        dismiss();
        return;
      }
      const id = ++nextQuickActionId;
      record.pending = { id, action };
      try {
        await chrome.runtime.sendMessage({ type: "quick-action", id, action });
      } catch {
        // A closed worker or disconnected extension cannot accept this gesture.
      } finally {
        if (selected === record) dismiss();
      }
    }

    async function read({ id, action, pageUrl, exclusions: identifiers, maxLength, includeHints }) {
      const pending = selected?.pending;
      if (!pending || pending.used || pending.id !== id || pending.action !== action || pageUrl !== connectedUrl) {
        return { result: "unknown" };
      }
      pending.used = true;
      if (!Array.isArray(identifiers) || !Number.isInteger(maxLength) || maxLength < 1 || maxLength > textLimit) {
        return { result: "unknown" };
      }
      const result = currentSelection(selected, new Set(identifiers), maxLength, includeHints === true);
      if (action !== "copy" || typeof result.text !== "string") return result;
      try {
        await navigator.clipboard.writeText(result.text);
        return { status: "copied" };
      } catch {
        return { status: "copy-unavailable" };
      }
    }

    window.addEventListener("pointerdown", event => {
      if (!event.isTrusted) return;
      const path = event.composedPath();
      if (path.includes(host)) {
        event.preventDefault();
        return;
      }
      dismiss();
      if (!stopSelection && event.isPrimary && event.button === 0) {
        pointerStart = { id: event.pointerId, target: path[0] };
      }
    }, options);
    window.addEventListener("pointerup", event => {
      if (!event.isTrusted || !event.isPrimary || event.button !== 0 || !pointerStart
        || pointerStart.id !== event.pointerId) return;
      const { target } = pointerStart;
      pointerStart = undefined;
      scheduleShow(event, event.composedPath()[0], target);
    }, options);
    window.addEventListener("keyup", event => {
      if ((event.shiftKey && /^(Arrow|Home|End|Page)/.test(event.key))
        || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a")) scheduleShow(event, document.activeElement);
    }, options);
    window.addEventListener("keydown", event => {
      if (event.key === "Escape") dismiss();
      if (selected && event.isTrusted && event.key === "Tab" && !event.shiftKey
        && !event.ctrlKey && !event.altKey && !event.metaKey && !event.composedPath().includes(host)) {
        if (currentSelection(selected, exclusions, textLimit).text === undefined) {
          dismiss();
          return;
        }
        event.preventDefault();
        selected.firstButton.focus({ preventScroll: true });
      }
    }, options);
    document.addEventListener("selectionchange", () => {
      if (selected && currentSelection(selected, exclusions, textLimit).text === undefined) dismiss();
    }, options);
    document.addEventListener("focusin", event => {
      if (selected && event.target !== host && event.target !== selected.source.field) dismiss();
    }, options);
    for (const event of ["contextmenu", "input", "pointercancel", "scroll", "resize", "blur"]) {
      window.addEventListener(event, dismiss, { signal: listeners.signal, capture: event !== "blur" });
    }
    document.addEventListener("visibilitychange", dismiss, options);
    function pageChanged() {
      if (connectedUrl !== location.href) disconnect();
      else dismiss();
    }
    window.addEventListener("popstate", pageChanged, options);
    window.addEventListener("hashchange", pageChanged, options);
    window.navigation?.addEventListener("currententrychange", pageChanged, options);
    viewport?.addEventListener("scroll", dismiss, options);
    viewport?.addEventListener("resize", dismiss, options);
    return { dismiss, read, dispose() { listeners.abort(); dismiss(); } };
  }

  function elementId(element, signature = "", ids = elementIds) {
    const existing = ids.get(element);
    if (existing?.signature === signature) return existing.id;
    const id = String(++nextElementId);
    ids.set(element, { signature, id });
    return id;
  }

  function formId(form) {
    return elementId(form, JSON.stringify([form.id, form.getAttribute("name"), form.getAttribute("aria-label"),
      form.method, form.action || form.getAttribute("action")]));
  }

  function formLabel(form, index) {
    const name = [form.getAttribute("aria-label"), form.getAttribute("name"), form.id]
      .find(value => value?.trim())?.trim().slice(0, 100);
    return name ? `${index + 1}. ${name}` : `Form ${index + 1}`;
  }

  function fieldLabel(field, fallback, allowIdentifiers = true) {
    const labels = fieldLabels(field);
    if (allowIdentifiers) labels.push(field.getAttribute("name"), field.id);
    return labels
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

  function readFormValue({ controls: [field, ...others], kind }, allowIdentifiers = true) {
    if (kind === "number" && field.validity?.badInput) return null;
    if (kind === "checkbox") return field.checked;
    if (kind === "radio") {
      const selected = [field, ...others].filter(option => option.checked);
      if (selected.length > 1) return null;
      return selected.map(option => ({
        id: elementIds.get(option).id, value: option.value, label: fieldLabel(option, "", allowIdentifiers)
      }));
    }
    if (kind === "select-one" || kind === "select-multiple") {
      if (field.selectedOptions.length > 30) return null;
      return Array.from(field.selectedOptions)
        .filter(option => !isPlaceholder(field, option))
        .map(option => ({ id: elementId(option), value: option.value, label: option.label.slice(0, 120) }));
    }
    return field.value;
  }

  function visibleField(control) {
    return control.isConnected && control.getClientRects().length
      && !control.closest("[hidden], [data-form-helper-ui]")
      && getComputedStyle(control).visibility === "visible"
      && control.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false;
  }

  function mappingEligible(source, exclusions) {
    return source.id && source.controls.every(control => !isExcludedField(control, exclusions) && visibleField(control));
  }

  function radioLabel(source, allowIdentifiers = true) {
    if (source.kind !== "radio") return "";
    const [field] = source.controls;
    const legend = fieldsetLegend(field);
    return (legend && labelText(legend).trim().slice(0, 120)) || (allowIdentifiers && field.name?.slice(0, 120)) || "";
  }

  function choiceDefinitions(source) {
    const [field] = source.controls;
    // Choice definitions are independent of which options are currently selected.
    const controls = source.kind === "radio" ? source.controls : field.options;
    if (!controls) return undefined;
    if (controls.length > 300) return null;
    const choices = Array.from(controls, option =>
      [source.kind === "radio" ? fieldLabel(option, "") : option.label, option.getAttribute("value")]);
    return choices.some(([label, code]) => label.length > 120 || (code?.length ?? 0) > 120) ? null : choices;
  }

  function mappingMetadata(source) {
    const [field] = source.controls;
    const rawName = field.getAttribute("name") || "";
    const rawId = field.id;
    const name = rawName.slice(0, 100);
    const htmlId = rawId.slice(0, 100);
    const autocomplete = (field.getAttribute("autocomplete") || "").toLowerCase().split(/\s+/)
      .filter(token => token && token.length <= 100).slice(0, 8);
    const labels = source.kind === "radio" ? [radioLabel(source)] : fieldLabels(field);
    const hints = [...new Set([...labels, rawName.length <= 100 ? name : "", rawId.length <= 100 ? htmlId : ""]
      .map(hint => hint.trim()).filter(Boolean))];
    const bounded = hints.length <= 10 && hints.every(hint => hint.length <= 120);
    const locatorId = source.kind === "radio" ? "" : rawId;
    const choices = choiceDefinitions(source);
    const descriptor = bounded && choices !== null && (rawName.trim() || locatorId.trim())
      && rawName.length <= 100 && locatorId.length <= 100
      ? JSON.stringify([source.kind, rawName, locatorId, labels.map(label => label.trim()).filter(Boolean), autocomplete,
        ...(choices === undefined ? [] : [choices])])
      : null;
    const metadata = { name, htmlId, autocomplete, hints: bounded ? hints : null,
      locator: descriptor?.length <= 4000 ? descriptor : null };
    return { ...metadata, id: elementId(field, JSON.stringify([source.id, metadata, choices]), mappingIds) };
  }

  function templateContext(form) {
    const id = form.id;
    const name = form.getAttribute("name") || "";
    if ((!id.trim() && !name.trim()) || id.length > 100 || name.length > 100) return null;
    try {
      const page = new URL(location.href);
      const action = new URL(form.action || location.href, page);
      if (![page, action].every(url => ["https:", "http:", "file:"].includes(url.protocol)
        && url.pathname.length <= 1000)) return null;
      const label = form.getAttribute("aria-label") || "";
      if (label.length > 120) return null;
      return JSON.stringify([page.protocol, page.origin, page.pathname, id, name, label,
        form.method || "get", action.protocol, action.origin, action.pathname]);
    } catch {
      return null;
    }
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
    const structure = message.type === "read-mapping-structure";
    const readFields = message.readFields;
    if (structure && readFields !== undefined && (!Array.isArray(readFields) || readFields.length > 100
      || readFields.some(id => typeof id !== "string" || !/^\d{1,16}$/.test(id)))) return { status: "form-unavailable" };
    const selected = structure && readFields ? new Set(readFields) : null;
    const detect = message.type === "detect-fields" || structure;
    const includeStructure = structure || (detect && message.includeStructure === true);
    const copy = message.type === "read-form" && message.copy === true;
    if (includeStructure) {
      const positions = new Map(Array.from(form.elements, (control, index) => [control, index]));
      fields.sort((left, right) => positions.get(left.controls[0]) - positions.get(right.controls[0]));
    }
    if (message.type === "go-to-form-field") {
      if (stopSelection) return { status: "field-unavailable" };
      let source;
      if (message.mapped === true && message.fromSaved === true) {
        // A reused mapping also needs a unique saved locator in the current form.
        const mapped = fields.filter(item => mappingEligible(item, exclusions))
          .map(item => ({ item, metadata: mappingMetadata(item) }));
        const match = mapped.find(({ metadata }) => metadata.id === message.fieldId);
        if (!match?.metadata.locator
          || mapped.filter(({ metadata }) => metadata.locator === match.metadata.locator).length !== 1) {
          return { status: "field-unavailable" };
        }
        source = match.item;
      } else {
        source = fields.find(item => message.mapped === true
          ? mappingEligible(item, exclusions) && mappingMetadata(item).id === message.fieldId
          : item.id === message.fieldId);
      }
      if (!source?.id || excluded(source)) return { status: "field-unavailable" };
      const field = source.controls.find(visibleField);
      if (!field) return { status: "field-unavailable" };
      field.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
      return { status: highlightField(field, form) ? "ok" : "field-unavailable" };
    }
    const snapshot = { fields: [], skipped: 0 };
    let size = 0;
    for (const source of fields) {
      if (detect ? !mappingEligible(source, exclusions) : excluded(source)) continue;
      if (!source.id || snapshot.fields.length >= 100) {
        snapshot.skipped++;
        continue;
      }
      const mapping = detect ? mappingMetadata(source) : undefined;
      let value = !structure || selected?.has(mapping.id) ? readFormValue(source, !copy) : null;
      if (value === null || (typeof value === "string" && value.length > 2000)
        || (Array.isArray(value) && (value.length > 30 || value.some(option => option.value.length > 2000)))) {
        if (!detect) {
          snapshot.skipped++;
          continue;
        }
        value = null;
      }
      const [field] = source.controls;
      const groupLabel = radioLabel(source, !copy);
      const label = groupLabel || fieldLabel(field, `Field ${snapshot.fields.length + 1}`, !copy);
      const record = { id: source.id, kind: source.kind, label, value };
      if (detect) record.mapping = mapping;
      if (includeStructure) {
        // These explicit label sources have no name/ID fallback. Local mapping
        // metadata above is kept separate from the structure sent for review.
        const legend = fieldsetLegend(field);
        const text = input => typeof input === "string" && input.length <= 100 ? input.trim() : "";
        record.structure = {
          label: text(source.kind === "radio" ? (legend && labelText(legend)) : fieldLabels(field).find(item => item.trim())),
          group: text(legend && labelText(legend)),
          required: source.controls.some(control => control.required === true)
        };
      }
      const length = JSON.stringify(record).length;
      if (size + length > 80000) {
        snapshot.skipped++;
        continue;
      }
      size += length;
      snapshot.fields.push(record);
    }
    const context = detect ? templateContext(form) : null;
    const uniqueContext = context && !forms.some(item => item !== form && templateContext(item) === context);
    const title = includeStructure ? form.getAttribute("aria-label") : null;
    return { status: "ok", snapshot, ...(detect && { templateContext: uniqueContext ? context : null }),
      ...(includeStructure && { title: title?.length <= 100 ? title.trim() : "" }),
      ...(copy && { label: form.getAttribute("aria-label")?.trim().slice(0, 100) || `Form ${forms.indexOf(form) + 1}` }) };
  }

  function highlightField(field, form) {
    clearFieldHighlight?.();
    const parent = field.parentElement;
    const marker = document.createElement("div");
    marker.setAttribute("data-form-helper-ui", "");
    marker.setAttribute("aria-hidden", "true");
    marker.inert = true;
    for (const [key, value] of Object.entries({
      all: "initial", position: "fixed", "pointer-events": "none", "z-index": "2147483647",
      "box-sizing": "border-box", border: "2px solid #4f46e5", "border-radius": "6px", "box-shadow": "0 0 0 1px white"
    })) marker.style.setProperty(key, value, "important");
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    const observer = new MutationObserver(position);
    const timer = setTimeout(remove, 2500);
    function remove() {
      clearTimeout(timer);
      observer.disconnect();
      listeners.abort();
      marker.remove();
      clearFieldHighlight = undefined;
    }
    function position() {
      if (!visibleField(field) || field.form !== form || field.parentElement !== parent
        || connectedUrl !== location.href || !marker.isConnected) return remove();
      const { left, top, width, height } = field.getBoundingClientRect();
      if (!width || !height) return remove();
      for (const [key, value] of Object.entries({ left, top, width, height })) {
        marker.style.setProperty(key, value + "px", "important");
      }
    }
    document.documentElement.append(marker);
    clearFieldHighlight = remove;
    for (let element = field; element; element = element.parentElement) {
      observer.observe(element, { childList: element !== field, attributes: true,
        attributeFilter: ["hidden", "style", "class", "form"] });
    }
    window.addEventListener("scroll", position, options);
    window.addEventListener("resize", position, options);
    window.addEventListener("popstate", position, options);
    window.addEventListener("hashchange", position, options);
    window.navigation?.addEventListener("currententrychange", position, options);
    position();
    return !listeners.signal.aborted;
  }

  function intersect(a, b) {
    const box = {
      left: Math.max(a.left, b.left), top: Math.max(a.top, b.top),
      right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom)
    };
    return box.right > box.left && box.bottom > box.top ? box : null;
  }

  function selectionCandidates(root, region, exclusions, { includeFieldHint, preserveTextSpacing, mappingFormId }) {
    const candidates = [];
    let limited = false;
    let full = false;
    let visited = 0;
    let glyphBudget = 4000;
    let size = 0;
    const clips = new WeakMap();
    const excludedFields = new WeakMap();
    const viewport = { left: 0, top: 0,
      right: document.documentElement.clientWidth, bottom: document.documentElement.clientHeight };
    const ignored = `script, style, template, noscript, iframe, object, embed, svg, [hidden], [data-form-helper-ui], ${editableSelector}`;
    const range = document.createRange();
    const mappingControls = new Map();
    const selectedSources = new Set();
    if (mappingFormId) {
      const form = Array.from(document.forms).find(item => formId(item) === mappingFormId);
      if (!form?.isConnected) return { candidates, limited };
      for (const source of fieldSources(form)) {
        if (!mappingEligible(source, exclusions)) continue;
        for (const control of source.controls) mappingControls.set(control, source);
      }
    }

    function excluded(field) {
      if (!excludedFields.has(field)) excludedFields.set(field, isExcludedField(field, exclusions));
      return excludedFields.get(field);
    }

    function clipFor(element) {
      if (!element) return viewport;
      if (clips.has(element)) return clips.get(element);
      let clip = null;
      const container = element.parentElement;
      const closedDetails = container?.localName === "details" && !container.open
        && element !== container.querySelector(":scope > summary");
      if (!element.matches(ignored) && !element.shadowRoot
        && !closedDetails && !(element.localName === "label" && element.control && excluded(element.control))) {
        const parent = clipFor(container);
        if (parent) {
          const style = getComputedStyle(element);
          if (style.display !== "none" && style.visibility === "visible" && Number(style.opacity) !== 0
            && style.contentVisibility !== "hidden" && !isMasked(element, style)) {
            clip = parent;
            const clipsX = style.overflowX !== "visible";
            const clipsY = style.overflowY !== "visible";
            if ((clipsX || clipsY) && element !== document.documentElement && element !== document.body) {
              const rect = element.getBoundingClientRect();
              const left = rect.left + element.clientLeft;
              const top = rect.top + element.clientTop;
              clip = intersect(parent, {
                left: clipsX ? left : parent.left, right: clipsX ? left + element.clientWidth : parent.right,
                top: clipsY ? top : parent.top, bottom: clipsY ? top + element.clientHeight : parent.bottom
              });
            }
          }
        }
      }
      clips.set(element, clip);
      return clip;
    }

    function add(candidate) {
      const length = JSON.stringify(candidate).length;
      if (candidates.length >= 60 || size + length > 40000) {
        limited = true;
        full = true;
        return;
      }
      size += length;
      candidates.push(candidate);
    }

    function collectField(field, clip) {
      if (![...field.getClientRects()].some(rect => intersect(rect, clip))) return;
      if (mappingFormId) {
        const source = mappingControls.get(field);
        if (!source || selectedSources.has(source)) return;
        const { id } = mappingMetadata(source);
        selectedSources.add(source);
        add({ kind: "mapping-field", id, label: radioLabel(source) || fieldLabel(source.controls[0], "Form field") });
        return;
      }
      if (excluded(field)) return;
      if (field.type === "radio" && !elementIds.has(field)) elementId(field);
      let value = readFormValue({ controls: [field], kind: field.type });
      if (value === null) return;
      if (Array.isArray(value)) value = value.map(option => option.value);
      if ([value].flat().some(item => typeof item === "string" && item.length > 1500)) {
        limited = true;
        return;
      }
      const hint = includeFieldHint ? [...fieldIdentifiers(field), ...fieldLabels(field)].join(" ").slice(0, 300) : "";
      add({ kind: "field", fieldType: field.type, value, ...(hint && { hint }) });
    }

    function collectText(node, clip) {
      const parent = node.parentElement;
      if (parent.localName === "details" && !parent.open) return;
      if (node.length > 1500) {
        if ([...parent.getClientRects()].some(rect => intersect(rect, clip))) limited = true;
        return;
      }
      if (!node.data.trim()) return;
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter(rect => rect.width && rect.height);
      if (!rects.some(rect => intersect(rect, clip))) return;
      if (rects.every(rect => rect.left >= clip.left && rect.top >= clip.top
        && rect.right <= clip.right && rect.bottom <= clip.bottom)) {
        const preserve = preserveTextSpacing && ["pre", "pre-wrap", "break-spaces"].includes(getComputedStyle(parent).whiteSpace);
        add({ kind: "text", text: preserve ? node.data : node.data.trim() });
        return;
      }
      let offset = 0;
      let text = "";
      for (const character of node.data) {
        if (glyphBudget-- <= 0) {
          limited = true;
          return;
        }
        range.setStart(node, offset);
        offset += character.length;
        range.setEnd(node, offset);
        const visible = [...range.getClientRects()].some(rect => intersect(rect, clip));
        text += visible ? character : " ";
      }
      if (text.trim()) add({ kind: "text", text: text.trim() });
    }

    const area = region ? intersect(viewport, region) : viewport;
    function selectedClip(element) {
      const clip = clipFor(element);
      return area && clip && intersect(area, clip);
    }

    if (!root || !area) return { candidates, limited };
    if (mappingFormId && region) {
      for (const field of mappingControls.keys()) {
        if (full) break;
        if (!root.contains(field)) continue;
        const clip = selectedClip(field);
        if (clip) collectField(field, clip);
      }
      return { candidates, limited };
    }
    if (root.matches(fieldSelector)) {
      const clip = selectedClip(root);
      if (clip) collectField(root, clip);
      return { candidates, limited };
    }
    if (!selectedClip(root)) return { candidates, limited };
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (full || ++visited > 5000) return NodeFilter.FILTER_ACCEPT;
        if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
        const clip = selectedClip(node);
        if (!clip) return NodeFilter.FILTER_REJECT;
        if (node.matches(fieldSelector)) {
          collectField(node, clip);
          // Native controls supply their current value, including selects and textareas with child text.
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_SKIP;
      }
    });
    while (walker.nextNode()) {
      if (full) break;
      if (visited > 5000) {
        limited = true;
        break;
      }
      const clip = selectedClip(walker.currentNode.parentElement);
      if (clip && !mappingFormId) collectText(walker.currentNode, clip);
    }
    return { candidates, limited };
  }

  function blockSelectionEvent(event) {
    if (!event.isTrusted) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function startSelection(exclusions, captureOptions, reply) {
    const host = document.createElement("div");
    host.setAttribute("data-form-helper-ui", "");
    host.setAttribute("aria-hidden", "true");
    for (const [key, value] of Object.entries({
      all: "initial", position: "fixed", inset: "0", cursor: "crosshair",
      "z-index": "2147483647", "pointer-events": "auto", "touch-action": "none", "user-select": "none"
    })) host.style.setProperty(key, value, "important");
    const boundary = document.createElement("div");
    boundary.style.cssText = "display:none;position:absolute;box-sizing:border-box;pointer-events:none;"
      + "border:2px solid #4f46e5;border-radius:6px;background:#6366f133;box-shadow:0 0 0 1px white";
    host.attachShadow({ mode: "closed" }).append(boundary);
    document.documentElement.append(host);

    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    const expires = setTimeout(cancel, 45000);
    let start;
    let dragging = false;
    let complete;
    let releaseTimer;
    let hoverFrame;
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

    function finish(result) {
      if (listeners.signal.aborted) return;
      listeners.abort();
      clearTimeout(expires);
      clearTimeout(releaseTimer);
      cancelAnimationFrame(hoverFrame);
      host.remove();
      stopSelection = undefined;
      context = null;
      reply(result);
    }

    function cancel(event) {
      if (listeners.signal.aborted) return;
      if (start && event?.type !== "pointercancel" && event?.type !== "pagehide") {
        blockCancelledRelease(start.id, start.released);
      }
      finish({ status: "cancelled" });
    }

    function targetAt(x, y) {
      const target = document.elementsFromPoint(x, y).find(element => element !== host);
      if (!target || target === document.body || target === document.documentElement
        || target.closest("[data-form-helper-ui]")) return null;
      return target.closest(fieldSelector) || target.closest("label")?.control || target;
    }

    function rectangle(x, y) {
      const left = Math.min(x, start.x);
      const top = Math.min(y, start.y);
      return { left, top, right: Math.max(left + 1, x, start.x), bottom: Math.max(top + 1, y, start.y) };
    }

    function show(box) {
      const animate = box && !dragging && !reducedMotion.matches && boundary.style.display === "block";
      boundary.style.transition = animate ? "left 150ms ease-out, top 150ms ease-out, width 150ms ease-out, height 150ms ease-out" : "none";
      boundary.style.display = box ? "block" : "none";
      if (!box) return;
      boundary.style.left = `${box.left}px`;
      boundary.style.top = `${box.top}px`;
      boundary.style.width = `${box.right - box.left}px`;
      boundary.style.height = `${box.bottom - box.top}px`;
    }

    window.addEventListener("pointerdown", event => {
      if (!event.isTrusted) return;
      blockSelectionEvent(event);
      if (!start && event.isPrimary && event.button === 0) {
        const { pointerId: id, clientX: x, clientY: y } = event;
        start = { id, x, y, target: targetAt(x, y), scrollX: window.scrollX, scrollY: window.scrollY };
      }
    }, options);
    window.addEventListener("pointermove", event => {
      if (!event.isTrusted || !event.isPrimary || complete) return;
      if (start && start.id !== event.pointerId) return;
      const { clientX: x, clientY: y } = event;
      if (start && Math.hypot(x - start.x, y - start.y) >= 5) dragging = true;
      cancelAnimationFrame(hoverFrame);
      hoverFrame = requestAnimationFrame(() => {
        show(dragging ? rectangle(x, y) : targetAt(x, y)?.getBoundingClientRect());
      });
    }, options);
    window.addEventListener("pointerup", event => {
      if (!event.isTrusted) return;
      blockSelectionEvent(event);
      if (!start || start.id !== event.pointerId || complete) return;
      start.released = true;
      if (!host.isConnected || connectedUrl !== location.href || document.hidden
        || start.scrollX !== window.scrollX || start.scrollY !== window.scrollY) {
        cancel();
        return;
      }
      const { clientX: x, clientY: y } = event;
      const isDrag = dragging || Math.hypot(x - start.x, y - start.y) >= 5;
      cancelAnimationFrame(hoverFrame);
      try {
        const target = !isDrag && start.target?.isConnected && start.target === targetAt(x, y) ? start.target : null;
        const result = selectionCandidates(isDrag ? document.body : target,
          isDrag ? rectangle(x, y) : null, exclusions, captureOptions);
        complete = { status: result.candidates.length ? "captured" : "empty", ...result };
      } catch {
        complete = { status: "unavailable" };
      }
      // Keep the shield through the native click that follows pointerup.
      releaseTimer = setTimeout(() => finish(complete), 0);
    }, options);
    window.addEventListener("click", event => {
      if (!event.isTrusted || event.detail === 0) return;
      blockSelectionEvent(event);
      if (complete) finish(complete);
    }, options);
    for (const type of ["mousedown", "mouseup", "auxclick", "contextmenu", "selectstart", "dragstart"]) {
      window.addEventListener(type, blockSelectionEvent, options);
    }
    window.addEventListener("keydown", event => {
      if (!event.isTrusted || event.key !== "Escape") return;
      blockSelectionEvent(event);
      cancel();
    }, options);
    for (const type of ["scroll", "resize"]) {
      window.addEventListener(type, event => {
        if (start) cancel(event);
        else {
          cancelAnimationFrame(hoverFrame);
          show(null);
        }
      }, options);
    }
    for (const type of ["blur", "pagehide", "popstate", "hashchange"]) {
      window.addEventListener(type, cancel, options);
    }
    window.addEventListener("pointercancel", event => {
      if (event.isTrusted && start?.id === event.pointerId) cancel(event);
    }, options);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) cancel();
    }, options);
    return cancel;
  }

  function blockCancelledRelease(pointerId, released) {
    const guard = new AbortController();
    const options = { capture: true, signal: guard.signal };
    let timer = setTimeout(cleanup, released ? 0 : 45000);
    function cleanup() {
      clearTimeout(timer);
      guard.abort();
    }
    for (const type of ["pointerdown", "pointercancel", "pagehide"]) {
      window.addEventListener(type, event => {
        if (event.isTrusted) cleanup();
      }, options);
    }
    window.addEventListener("pointerup", event => {
      if (!event.isTrusted || event.pointerId !== pointerId) return;
      blockSelectionEvent(event);
      released = true;
      clearTimeout(timer);
      timer = setTimeout(cleanup, 0);
    }, options);
    window.addEventListener("mouseup", event => {
      if (released) blockSelectionEvent(event);
    }, options);
    window.addEventListener("click", event => {
      if (!event.isTrusted || !released || event.detail === 0
        || (event.pointerId !== undefined && event.pointerId !== pointerId)) return;
      blockSelectionEvent(event);
      cleanup();
    }, options);
  }

  chrome.runtime.onConnect.addListener(port => {
    if (port.name !== "form-helper-selection" || port.sender?.id !== chrome.runtime.id || port.sender.tab) return;
    let cancel;
    function start(message) {
      port.onMessage.removeListener(start);
      if (!connectedUrl || connectedUrl !== location.href || document.hidden || stopSelection
        || !Array.isArray(message?.exclusions) || message.exclusions.length > 100
        || message.exclusions.some(item => typeof item !== "string" || item.length > 100)) {
        port.postMessage({ status: "unavailable" });
        return;
      }
      context = null;
      quickActions?.dismiss();
      clearFieldHighlight?.();
      const options = {
        includeFieldHint: message.includeFieldHint === true,
        preserveTextSpacing: message.preserveTextSpacing === true,
        mappingFormId: typeof message.mappingFormId === "string" && /^\d{1,16}$/.test(message.mappingFormId)
          ? message.mappingFormId : undefined
      };
      cancel = startSelection(new Set(message.exclusions), options, result => {
        try { port.postMessage(result); } catch { /* The requester closed the port. */ }
      });
      stopSelection = cancel;
    }
    port.onMessage.addListener(start);
    port.onDisconnect.addListener(() => cancel?.());
  });

  function disconnect(event) {
    stopSelection?.(event);
    clearFieldHighlight?.();
    connectedUrl = undefined;
    configureQuickActions(null);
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
        configureQuickActions(null);
        respond({ status: "connected" });
        break;
      case "disconnect":
        disconnect();
        respond({ status: "disconnected" });
        break;
      case "reset-record":
        if (connectedUrl !== location.href) disconnect();
        if (connectedUrl) {
          stopSelection?.();
          quickActions?.dismiss();
          clearFieldHighlight?.();
          context = null;
        }
        respond({ status: connectedUrl ? "connected" : "disconnected" });
        break;
      case "page-status":
        if (connectedUrl !== location.href) disconnect();
        respond({ status: connectedUrl ? "connected" : "disconnected" });
        break;
      case "read-selection":
        if (connectedUrl !== location.href) disconnect();
        respond(checkSelection(message.pageUrl, message.exclusions, message.maxLength, message.includeHints === true));
        break;
      case "quick-actions-settings":
        if (connectedUrl !== location.href) disconnect();
        else configureQuickActions(message.quickActions);
        respond({ status: connectedUrl ? "connected" : "disconnected" });
        break;
      case "read-quick-action":
        if (connectedUrl !== location.href) disconnect();
        if (!quickActions) {
          respond({ result: "unknown" });
          break;
        }
        quickActions.read(message).then(respond, () => respond({ result: "unknown" }));
        return true;
      case "list-forms":
      case "read-form":
      case "detect-fields":
      case "read-mapping-structure":
      case "go-to-form-field":
        respond(handleFormMessage(message));
        break;
    }
  });
})();

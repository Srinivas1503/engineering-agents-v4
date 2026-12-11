import { CALCULATOR_KEY, CALCULATOR_OPERATION_KEY, DEFAULT_CALCULATOR_OPERATION, getCalculatorEntries } from "../storage.js";

export const MAX_NUMBER_TEXT = 512;

const numberPattern = /^(?:(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d+)?|\.\d+)$/;
const europeanPattern = /^\d{1,3}(?:\.\d{3})+,\d+$/;
const currencySymbols = {
  "€": "EUR", "£": "GBP", "₹": "INR", "US$": "USD", "CA$": "CAD", "C$": "CAD",
  "AU$": "AUD", "A$": "AUD", "NZ$": "NZD", "HK$": "HKD", "S$": "SGD", "R$": "BRL"
};
const currencyCodes = Intl.supportedValuesOf?.("currency") ?? ["USD", "EUR", "GBP", "INR", "JPY", "CNY", "CAD", "AUD", "CHF", "NZD"];
const currencyToken = "(?:US\\$|CA\\$|AU\\$|NZ\\$|HK\\$|[ACRS]\\$|\\p{Sc}|"
  + currencyCodes.join("|") + "|usd|eur|gbp|inr|jpy|cny|cad|aud|chf)";
const decoratedNumber = new RegExp("^([+-])?\\s*(" + currencyToken + ")?\\s*([+-])?\\s*([\\d.,]+)\\s*(" + currencyToken + ")?$", "u");
const digitsToken = "(?:\\d|\\.\\d)[\\d.,]*";
const space = "[ \\t\\u00a0\\u202f]*";
const numberToken = "(?:(?:[+-]" + space + ")?" + currencyToken + ":?" + space + "(?:[+-]" + space + ")?" + digitsToken
  + "|[+-]?" + digitsToken + "(?:" + space + currencyToken + "(?!" + space + "[:+-]?\\s*\\d))?)";
const numericTokens = new RegExp(
  "(?<![#\\p{L}\\p{N}_.,/+-])(?:\\([ \\t]*" + numberToken + "[ \\t]*\\)|" + numberToken + ")(?![\\p{L}\\p{N}_/+-]|[.,]\\d)", "gu"
);
const trailingCurrency = new RegExp("^" + space + currencyToken + "(?![\\p{L}\\p{N}]|" + space + "[:+-]?\\s*\\d)", "u");
const nonOperandLabel = /(?:^|[^\p{L}\p{N}])(?:phone|mobile|telephone|tel|contact number|date|dob|birth|zip|postal|pin|id|identifier|reference|ref|account number|tracking number|(?:order|customer|invoice|record|serial) (?:no|number|code))(?:$|[^\p{L}\p{N}])/iu;
const structuredNumber = /(?<![\p{L}\p{N}])(?:(?:\+?\d{1,3}[ .-])?(?:\(\d{2,4}\)[ .-]?|\d{2,4}[ .-])\d{3,4}[ .-]\d{3,4}|\d{1,4}[-/]\d{1,2}(?:[-/]\d{1,4})?|\d{1,2}\.\d{1,2}\.\d{2,4}|\d{1,2}:\d{2}(?::\d{2})?|\d+[ \t]*[–—][ \t]*\d+|#[ \t]*\d+)(?!\d|[.,]\d)/gu;
const spacedGrouping = /(?<![\p{L}\p{N}.,])\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?(?!\d|[.,]\d)/gu;
const month = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";
const namedDate = new RegExp("\\b(?:" + month + "\\.?[ \\t]+\\d{1,2}|\\d{1,2}[ \\t]+" + month + "\\.?)(?:,?[ \\t]+\\d{4})?\\b", "gi");

export function parseNumber(input) {
  if (typeof input !== "string" || input.length > MAX_NUMBER_TEXT) return { error: "invalid-number" };
  const text = input.trim().replaceAll("−", "-");
  if (!text) return { error: "empty-number" };
  if (/[\r\n\u2028\u2029]/.test(text)) return { error: "invalid-number" };

  const accounting = text.startsWith("(") && text.endsWith(")");
  const match = decoratedNumber.exec(accounting ? text.slice(1, -1).trim() : text);
  if (!match) return { error: "invalid-number" };
  const [, signBefore, currencyBefore, signAfter, digits, currencyAfter] = match;
  if ((signBefore && signAfter) || (currencyBefore && currencyAfter)
    || (accounting && (signBefore || signAfter))) return { error: "invalid-number" };

  let normalized;
  if (numberPattern.test(digits)) normalized = digits.replaceAll(",", "");
  else if (europeanPattern.test(digits)) normalized = digits.replaceAll(".", "").replace(",", ".");
  else return { error: "invalid-number" };

  const negative = accounting || signBefore === "-" || signAfter === "-";
  const magnitude = Number(normalized);
  if (!Number.isFinite(magnitude) || (Number.isInteger(magnitude) && !Number.isSafeInteger(magnitude))
    || (magnitude === 0 && /[1-9]/.test(normalized))) {
    return { error: "out-of-range" };
  }
  const currency = currencyBefore || currencyAfter;
  return { value: negative && magnitude !== 0 ? -magnitude : magnitude,
    ...(currency && { currency: currencySymbols[currency] ?? currency.toUpperCase() }) };
}

export function capturedNumbers(candidates) {
  const numbers = [];
  for (const candidate of candidates) {
    const text = candidate.kind === "text" ? candidate.text : candidate.value;
    if (["tel", "email", "url"].includes(candidate.fieldType)) continue;
    const hint = (candidate.hint ?? "").replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ");
    if (nonOperandLabel.test(hint)) continue;
    if (candidate.kind === "field") {
      for (const value of Array.isArray(text) ? text : [text]) {
        const parsed = parseNumber(value);
        if (!parsed.error && !/^\s*(?:0\d+|\d{10,})\s*$/.test(value)) numbers.push(parsed);
      }
      continue;
    }
    const label = text.match(/^\s*([^:\n\d]+):/)?.[1];
    if (label && nonOperandLabel.test(label)) continue;
    const source = text.replaceAll("−", "-").replace(structuredNumber, " ").replace(namedDate, " ")
      .replace(spacedGrouping, " ");
    for (const match of source.matchAll(numericTokens)) {
      const token = match[0].trim().replace(":", "").replace(/[.,]$/, "");
      const after = source.slice(match.index + match[0].length);
      if (/^(?:0\d+|\d{10,})$/.test(token) || /^[ \t]*%/.test(after)) continue;
      const parsed = parseNumber(token);
      if (!parsed.error && !(parsed.currency && trailingCurrency.test(after))) numbers.push(parsed);
    }
  }
  return numbers;
}

const labels = {
  sum: "Add the selected numbers.",
  average: "Add the selected numbers and divide by how many are selected.",
  difference: "Subtract the second selected number from the first.",
  multiply: "Multiply the selected numbers.",
  divide: "Divide the first selected number by the second.",
  percentage: "The first selected number is the part and the second is the whole.",
  "unit-price": "The first selected number is the total price and the second is the quantity."
};
const pairs = new Set(["difference", "divide", "percentage", "unit-price"]);
const operandFormat = new Intl.NumberFormat("en-US", { useGrouping: false, maximumSignificantDigits: 17 });

function total(values, divisor = 1) {
  const sum = values.reduce((subtotal, value) => subtotal + value, 0);
  if (Number.isFinite(sum)) return sum / divisor;

  // Scale the terms when the intermediate sum overflows.
  const scale = Math.max(...values.map(value => Math.abs(value)));
  const scaledSum = values.reduce((subtotal, value) => subtotal + value / scale, 0);
  return (scaledSum / divisor) * scale;
}

export function calculate(operation, values) {
  if (!Object.hasOwn(labels, operation)) return { error: "invalid-operation" };
  if (!values.length) return { error: "empty-list" };
  if (!values.every(Number.isFinite)) return { error: "invalid-number" };
  if (pairs.has(operation) && values.length !== 2) return { error: "two-numbers" };

  const [first, second] = values;
  if (pairs.has(operation) && operation !== "difference" && second === 0) return { error: "zero-divisor" };

  let result;
  switch (operation) {
    case "sum":
      result = total(values);
      break;
    case "average":
      result = total(values, values.length);
      break;
    case "multiply":
      if (values.includes(0)) return { text: "0" };
      result = values.reduce((product, value) => product * value, 1);
      if (result === 0) return { error: "out-of-range" };
      break;
    case "difference":
      result = first - second;
      break;
    case "percentage":
      result = (first / second) * 100;
      if (result === 0 && first !== 0) result = (first * 100) / second;
      break;
    default:
      result = first / second;
  }
  if (!Number.isFinite(result)
    || (result === 0 && first !== 0 && pairs.has(operation) && operation !== "difference")) {
    return { error: "out-of-range" };
  }
  const displayed = Number.isSafeInteger(result) ? result : Number(result.toPrecision(15));
  return { text: String(Number.isFinite(displayed) ? displayed : result) + (operation === "percentage" ? "%" : "") };
}

export const calculatorErrors = {
  "empty-number": "Enter one number.",
  "invalid-number": "Use one number in a supported format, such as -$1,245.50.",
  "out-of-range": "The number or result is outside the supported range.",
  "invalid-operation": "Choose a calculation.",
  "empty-list": "Add a number to calculate.",
  "none-selected": "Select at least one number to calculate.",
  "mixed-currencies": "Select numbers with one currency at a time.",
  "two-numbers": "Select exactly two numbers for this operation.",
  "zero-divisor": "The second selected number must be nonzero.",
  "missing-entry": "That number is no longer in the list.",
  "list-full": "The list is full. Remove a number before adding another.",
  error: "Could not update the calculator. Try again."
};

export async function setupCalculator(send, initialChoices, context) {
  const form = document.querySelector("#calculator-entry");
  const input = document.querySelector("#calculator-number");
  const save = document.querySelector("#calculator-save");
  const cancel = document.querySelector("#calculator-cancel");
  const list = document.querySelector("#calculator-list");
  const clear = document.querySelector("#calculator-clear");
  const operation = document.querySelector("#calculator-operation");
  const hint = document.querySelector("#calculator-operands");
  const result = document.querySelector("#calculator-result");
  const status = document.querySelector("#calculator-status");
  const copy = document.querySelector("#calculator-copy");
  const capture = document.querySelector("#calculator-capture");
  const loadError = "Could not load the calculator. Clear numbers to reset it.";
  let entries = [];
  let editingId = null;
  let resultText = "";
  let refreshId = 0;
  let operationChanged = false;
  let selectionPort;
  let pendingInclusions = 0;

  function stopCapture(message) {
    const port = selectionPort;
    selectionPort = undefined;
    port?.disconnect();
    capture.textContent = "Select Numbers";
    status.textContent = message;
  }

  capture.addEventListener("click", () => {
    if (selectionPort) {
      stopCapture("Selection cancelled.");
      return;
    }
    const target = context();
    if (!Number.isInteger(target.tabId) || !Number.isInteger(target.windowId)) {
      status.textContent = "Connect to the page to select numbers.";
      return;
    }
    try {
      const port = chrome.runtime.connect({ name: "form-helper-selection" });
      selectionPort = port;
      capture.textContent = "Cancel selection";
      status.textContent = "Click a value or drag around numbers on the page. Press Escape to cancel.";
      port.onMessage.addListener(reply => {
        if (selectionPort !== port) return;
        const messages = {
          busy: "Finish the current page selection first.",
          unavailable: "Could not select numbers. Connect to the page and try again.",
          cancelled: "Selection cancelled.",
          empty: "No unambiguous numbers found. You can enter a number manually.",
          "list-full": calculatorErrors["list-full"]
        };
        const message = reply.status === "added"
          ? (reply.added === 1 ? "Added 1 number." : "Added " + reply.added + " numbers.")
          : messages[reply.status] ?? calculatorErrors.error;
        stopCapture(message + (reply.limited ? " Selection or list limit reached." : ""));
      });
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        if (selectionPort === port) stopCapture("Selection ended. Select Numbers to try again.");
      });
      port.postMessage({ type: "start", feature: "calculator", ...target });
    } catch {
      stopCapture("Could not start selection. Try again.");
    }
  });

  function resetEditor() {
    editingId = null;
    input.value = "";
    save.textContent = "Add number";
    cancel.hidden = true;
    status.textContent = "";
  }

  function renderResult() {
    hint.textContent = labels[operation.value];
    const selected = entries.filter(entry => entry.included !== false);
    const currencies = new Set(selected.map(entry => entry.currency).filter(Boolean));
    const calculation = currencies.size > 1 ? { error: "mixed-currencies" }
      : entries.length && !selected.length ? { error: "none-selected" }
        : calculate(operation.value, selected.map(entry => entry.value));
    resultText = calculation.text ?? "";
    result.textContent = resultText || calculatorErrors[calculation.error];
    copy.disabled = !resultText || pendingInclusions > 0;
  }

  function resetOperation() {
    operationChanged = true;
    operation.value = DEFAULT_CALCULATOR_OPERATION;
    renderResult();
  }

  async function refresh() {
    const request = ++refreshId;
    const current = await getCalculatorEntries().catch(() => null);
    if (request !== refreshId) return;
    entries = current ?? [];
    clear.disabled = current?.length === 0;
    if (editingId && !entries.some(entry => entry.id === editingId)) resetEditor();
    if (!current) status.textContent = loadError;
    else if (status.textContent === loadError) status.textContent = "";
    const focusedId = document.activeElement?.dataset?.includeId;
    let focusedCheckbox;
    list.replaceChildren(...entries.map(({ id, value, currency, included }, index) => {
      const row = document.createElement("li");
      row.dataset.id = id;
      const number = document.createElement("span");
      number.textContent = (currency ? currency + " " : "") + operandFormat.format(value);
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = included !== false;
      checkbox.dataset.includeId = id;
      checkbox.setAttribute("aria-label", "Include number " + (index + 1) + ", " + number.textContent);
      if (focusedId === id) focusedCheckbox = checkbox;
      const label = document.createElement("label");
      label.append(checkbox, number);
      const edit = document.createElement("button");
      edit.textContent = "Edit";
      edit.dataset.action = "edit";
      edit.setAttribute("aria-label", `Edit number ${index + 1}`);
      const remove = document.createElement("button");
      remove.textContent = "Remove";
      remove.dataset.action = "remove";
      remove.setAttribute("aria-label", `Remove number ${index + 1}`);
      row.append(label, edit, remove);
      return row;
    }));
    focusedCheckbox?.focus();
    renderResult();
  }

  list.addEventListener("change", async event => {
    const checkbox = event.target;
    if (!checkbox.dataset.includeId) return;
    pendingInclusions++;
    copy.disabled = true;
    try {
      await update({ action: "include", id: checkbox.dataset.includeId, included: checkbox.checked });
      await refresh();
    } finally {
      pendingInclusions--;
      renderResult();
    }
  });

  async function update(message) {
    const reply = await send({ type: "calculator-update", ...message });
    status.textContent = reply.status === "ok" ? "" : (calculatorErrors[reply.status] ?? calculatorErrors.error);
    return reply.status === "ok";
  }

  list.addEventListener("click", event => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const id = button.parentElement.dataset.id;
    if (button.dataset.action === "remove") {
      update({ action: "remove", id });
      return;
    }
    const entry = entries.find(item => item.id === id);
    if (!entry) return;
    editingId = id;
    input.value = (entry.currency ? entry.currency + " " : "") + operandFormat.format(entry.value);
    save.textContent = "Save number";
    cancel.hidden = false;
    status.textContent = "";
    input.focus();
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (save.disabled) return;
    save.disabled = cancel.disabled = input.readOnly = true;
    const id = editingId;
    if (await update({ action: id ? "edit" : "add", id, text: input.value }) && editingId === id) resetEditor();
    save.disabled = cancel.disabled = input.readOnly = false;
  });
  cancel.addEventListener("click", resetEditor);
  clear.addEventListener("click", async () => {
    if (selectionPort) stopCapture("");
    if (await update({ action: "clear" })) resetEditor();
  });
  operation.addEventListener("change", async () => {
    operationChanged = true;
    renderResult();
    const value = operation.value;
    const reply = await send({ type: "save-panel-choice", key: CALCULATOR_OPERATION_KEY, value });
    if (reply.status !== "ok" && operation.value === value) {
      status.textContent = "Could not remember the selected operation.";
    }
  });
  copy.addEventListener("click", async () => {
    if (!resultText || pendingInclusions) return;
    try {
      await navigator.clipboard.writeText(resultText);
      status.textContent = "Result copied.";
    } catch {
      status.textContent = "Clipboard access failed. You can select and copy the displayed result.";
    }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "session") return;
    if (Object.hasOwn(changes, CALCULATOR_OPERATION_KEY) && changes[CALCULATOR_OPERATION_KEY].newValue === undefined) {
      resetOperation();
    }
    if (Object.hasOwn(changes, CALCULATOR_KEY)) {
      if (changes[CALCULATOR_KEY].newValue === undefined) resetEditor();
      refresh();
    }
  });
  const restoreOperation = initialChoices.then(reply => {
    if (!operationChanged && reply.status === "ok") {
      operation.value = reply.operation;
      renderResult();
    }
  });
  await Promise.all([restoreOperation, refresh()]);
  return ({ keepOperation = false } = {}) => {
    resetEditor();
    if (!keepOperation) resetOperation();
  };
}

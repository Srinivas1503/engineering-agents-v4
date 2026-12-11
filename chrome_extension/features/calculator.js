import { CALCULATOR_KEY, CALCULATOR_OPERATION_KEY, DEFAULT_CALCULATOR_OPERATION, getCalculatorEntries } from "../storage.js";

export const MAX_NUMBER_TEXT = 512;

const numberPattern = /^(?:(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d+)?|\.\d+)$/;
const europeanPattern = /^\d{1,3}(?:\.\d{3})+,\d+$/;
const decoratedNumber = /^([+-])?\s*(\p{Sc})?\s*([+-])?\s*([\d.,]+)\s*(\p{Sc})?$/u;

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
  return { value: negative && magnitude !== 0 ? -magnitude : magnitude };
}

const labels = {
  sum: "Add all numbers in the list.",
  average: "Add all numbers and divide by the number of entries.",
  difference: "Use two numbers. Subtract number 2 from number 1.",
  multiply: "Multiply all numbers in the list.",
  divide: "Use two numbers. Divide number 1 by number 2.",
  percentage: "Use two numbers. Number 1 is the part and number 2 is the whole.",
  "unit-price": "Use two numbers. Number 1 is the total price and number 2 is the quantity."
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
  "two-numbers": "This operation requires exactly two numbers.",
  "zero-divisor": "Number 2 must be nonzero.",
  "missing-entry": "That number is no longer in the list.",
  "list-full": "The list is full. Remove a number before adding another.",
  error: "Could not update the calculator. Try again."
};

export async function setupCalculator(send, initialChoices) {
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
  const loadError = "Could not load the calculator. Clear numbers to reset it.";
  let entries = [];
  let editingId = null;
  let resultText = "";
  let refreshId = 0;
  let operationChanged = false;

  function resetEditor() {
    editingId = null;
    input.value = "";
    save.textContent = "Add number";
    cancel.hidden = true;
    status.textContent = "";
  }

  function renderResult() {
    hint.textContent = labels[operation.value];
    const calculation = calculate(operation.value, entries.map(entry => entry.value));
    resultText = calculation.text ?? "";
    result.textContent = resultText || calculatorErrors[calculation.error];
    copy.disabled = !resultText;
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
    list.replaceChildren(...entries.map(({ id, value }, index) => {
      const row = document.createElement("li");
      row.dataset.id = id;
      const number = document.createElement("span");
      number.textContent = operandFormat.format(value);
      const edit = document.createElement("button");
      edit.textContent = "Edit";
      edit.dataset.action = "edit";
      edit.setAttribute("aria-label", `Edit number ${index + 1}`);
      const remove = document.createElement("button");
      remove.textContent = "Remove";
      remove.dataset.action = "remove";
      remove.setAttribute("aria-label", `Remove number ${index + 1}`);
      row.append(number, edit, remove);
      return row;
    }));
    renderResult();
  }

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
    input.value = operandFormat.format(entry.value);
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
    if (!resultText) return;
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
  return () => {
    resetEditor();
    resetOperation();
  };
}

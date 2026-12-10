import { EXCLUSIONS_KEY, PAGE_PREFIX } from "../storage.js";

const svgNamespace = "http://www.w3.org/2000/svg";
const mapHeight = 360;
const laneNames = ["heading", "paragraph", "field"];
const unit = value => Number.isFinite(value) && value >= 0 && value <= 1;
const validRanges = ranges => Array.isArray(ranges) && ranges.every(range =>
  Array.isArray(range) && range.length === 2 && range.every(unit) && range[0] < range[1]);

export function mapFraction(position, start, length) {
  if (![position, start, length].every(Number.isFinite) || length <= 0) return null;
  return Math.max(0, Math.min(1, (position - start) / length));
}

function addRect(layer, x, width, start, end, className) {
  const rect = document.createElementNS(svgNamespace, "rect");
  rect.setAttribute("x", x);
  rect.setAttribute("width", width);
  rect.setAttribute("y", start * mapHeight);
  rect.setAttribute("height", (end - start) * mapHeight);
  if (className) rect.setAttribute("class", className);
  layer.append(rect);
}

export function setupScrollMap(send, context) {
  const button = document.querySelector("#scroll-map-toggle");
  const container = document.querySelector("#scroll-map-content");
  const map = document.querySelector("#scroll-map-image");
  const marks = document.querySelector("#scroll-map-marks");
  const coverage = document.querySelector("#scroll-map-coverage");
  const viewport = document.querySelector("#scroll-map-viewport");
  const progressText = document.querySelector("#scroll-map-progress");
  const status = document.querySelector("#scroll-map-status");
  let open = false;
  let wanted = false;
  let port = null;
  let version = 0;
  let progress = 0;

  function stop() {
    version++;
    const previous = port;
    port = null;
    previous?.disconnect();
    container.hidden = true;
    button.setAttribute("aria-expanded", "false");
    marks.replaceChildren();
    coverage.setAttribute("d", "");
    viewport.setAttribute("height", "0");
    progressText.textContent = "";
    progress = 0;
  }

  function render(message) {
    if (message?.type === "layout" && Array.isArray(message.lanes) && message.lanes.length === laneNames.length
      && message.lanes.every(validRanges)) {
      marks.replaceChildren();
      const widths = [38, 30, 18];
      const positions = [4, 46, 78];
      message.lanes.forEach((ranges, lane) => {
        for (const [start, end] of ranges) addRect(marks, positions[lane], widths[lane], start, end, laneNames[lane]);
      });
    }
    if (message?.type !== "viewport" || ![message.start, message.end, message.progress].every(unit)
      || message.start >= message.end) return;
    if (validRanges(message.viewed)) {
      const path = message.viewed.map(([start, end]) => `M0 ${start * mapHeight}H100V${end * mapHeight}H0Z`).join("");
      coverage.setAttribute("d", path);
    }
    viewport.setAttribute("y", message.start * mapHeight);
    viewport.setAttribute("height", (message.end - message.start) * mapHeight);
    progress = message.progress;
    const percent = Math.round(progress * 100);
    const fits = message.start === 0 && message.end === 1;
    progressText.textContent = fits ? "100% · Page fits in the viewport." : `${percent}% scrolled`;
    map.setAttribute("aria-valuenow", percent);
    map.setAttribute("aria-valuetext", progressText.textContent);
    container.hidden = false;
    button.setAttribute("aria-expanded", "true");
    status.textContent = "";
  }

  async function refresh() {
    stop();
    button.textContent = wanted ? "Hide map" : "Show map";
    if (!open || !wanted || document.visibilityState === "hidden") {
      status.textContent = "The scroll map is hidden.";
      return;
    }
    const current = version;
    const target = context();
    status.textContent = "Loading scroll map…";
    const reply = await send({ type: "scroll-map-target", ...target });
    if (current !== version) return;
    if (reply.status !== "ok") {
      status.textContent = reply.status === "disconnected"
        ? "Connect to this page to show its scroll map." : "Could not open the scroll map.";
      return;
    }
    try {
      const connection = chrome.tabs.connect(target.tabId, { documentId: reply.documentId, name: "scroll-map" });
      port = connection;
      connection.onMessage.addListener(message => {
        if (port === connection) render(message);
      });
      connection.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        if (port !== connection) return;
        port = null;
        stop();
        status.textContent = "The scroll map disconnected. Connect to the current page or show the map again.";
      });
      connection.postMessage({ type: "start", exclusions: reply.exclusions });
    } catch {
      stop();
      status.textContent = "Could not open the scroll map.";
    }
  }

  function navigate(fraction) {
    if (!port || fraction === null) return;
    try {
      port.postMessage({ type: "navigate", fraction });
    } catch {
      stop();
      status.textContent = "The scroll map disconnected.";
    }
  }

  button.addEventListener("click", () => {
    wanted = !wanted;
    refresh();
  });
  map.addEventListener("click", event => {
    const rect = map.getBoundingClientRect();
    navigate(mapFraction(event.clientY, rect.top, rect.height));
  });
  map.addEventListener("keydown", event => {
    const jumps = {
      Home: 0, End: 1, ArrowUp: progress - 0.03, ArrowDown: progress + 0.03,
      ArrowLeft: progress - 0.03, ArrowRight: progress + 0.03,
      PageUp: progress - 0.1, PageDown: progress + 0.1
    };
    if (!Object.hasOwn(jumps, event.key)) return;
    event.preventDefault();
    navigate(Math.max(0, Math.min(1, jumps[event.key])));
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (!open || !wanted) return;
    const page = changes[PAGE_PREFIX + context().tabId];
    if ((area === "session" && page?.oldValue?.documentId !== page?.newValue?.documentId)
      || (area === "local" && Object.hasOwn(changes, EXCLUSIONS_KEY))) refresh();
  });
  document.addEventListener("visibilitychange", () => {
    if (open && wanted) refresh();
  });

  function setOpen(value) {
    if (open === value) return;
    open = value;
    refresh();
  }
  return { refresh, setOpen, clearPage: stop };
}

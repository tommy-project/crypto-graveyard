// detail.js — tombstone detail panel (modal slide-over) per design §3.6, T6.
// Shows the full death record (all registry fields incl. epitaph + source
// link), live price/liquidity/market-cap, death drop, DexScreener link
// (omitted when snapshot-only), and a session-buried badge. Close on Esc,
// backdrop click, or X button. No wallet, no trade button.

const EM_DASH = "\u2014";

// The currently open panel. The backdrop and close button live inside it, so
// removing the panel tears down everything at once. Kept on a module-level
// reference so closeDetail() can find it without re-querying the DOM.
let panelEl = null;

/**
 * Coerce any value to a safe plain string for DOM textContent.
 * @param {*} value
 * @returns {string}
 */
function toText(value) {
  return value == null ? "" : String(value);
}

/**
 * Return a URL only when it is an http(s) URL, so an untrusted registry/API
 * string can never become a `javascript:` href. Returns null otherwise.
 * @param {*} url
 * @returns {string|null}
 */
function safeUrl(url) {
  if (typeof url !== "string" || url.length === 0) return null;
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

/**
 * Format a USD value for display. Returns an em dash when the value is not a
 * finite number, so a missing figure never renders as "undefined" or "NaN".
 * Larger values use grouped notation; tiny memecoin prices keep precision.
 * @param {*} value
 * @returns {string}
 */
function formatUsd(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return EM_DASH;
  if (value === 0) return "$0";
  if (Math.abs(value) >= 1) {
    return "$" + value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  }
  const str = value.toFixed(12).replace(/0+$/, "").replace(/\.$/, "");
  return "$" + str;
}

/**
 * Format the death-drop percentage. Returns an em dash when the value is null
 * or not a finite number, so a missing drop never renders as "null%" or "NaN%".
 * @param {*} dropPct
 * @returns {string}
 */
function formatDropPct(dropPct) {
  if (typeof dropPct !== "number" || !Number.isFinite(dropPct)) return EM_DASH;
  const rounded = Math.round(dropPct * 10) / 10;
  return rounded + "%";
}

/**
 * Build a labeled field row (`<div>` wrapping a `<dt>`/`<dd>` pair, which the
 * HTML spec permits inside a `<dl>`). The value node is appended as given, so
 * callers pass a text node or a pre-built link element — never raw HTML.
 * @param {string} label
 * {Node} valueNode
 * @returns {HTMLDivElement}
 */
function fieldRow(label, valueNode) {
  const row = document.createElement("div");
  row.className = "detail-row";
  const dt = document.createElement("dt");
  dt.className = "detail-label";
  dt.textContent = label;
  const dd = document.createElement("dd");
  dd.className = "detail-value";
  dd.appendChild(valueNode);
  row.appendChild(dt);
  row.appendChild(dd);
  return row;
}

/**
 * Build a value node for a field that should be a link. If `url` is a safe
 * http(s) URL, return an anchor (target _blank, noopener); otherwise return a
 * text node holding the em dash, so no unsafe href is ever set.
 * @param {*} url
 * @returns {Node}
 */
function linkOrDash(url) {
  const safe = safeUrl(url);
  if (safe) {
    const a = document.createElement("a");
    a.className = "detail-link";
    a.href = safe;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = safe;
    return a;
  }
  return document.createTextNode(EM_DASH);
}

/**
 * Escape-key handler for the open panel. Defined once at module scope so
 * closeDetail() removes the exact listener openDetail() added.
 * @param {KeyboardEvent} event
 * @returns {void}
 */
function onEsc(event) {
  if (event.key === "Escape") closeDetail();
}

/**
 * Open the detail panel populated from a single view model. Builds a modal
 * slide-over (panel + backdrop) and wires Esc, backdrop-click, and X-button
 * close. All registry text is set via textContent; links use sanitized hrefs
 * only, so untrusted values can never inject markup.
 *
 * The DexScreener link is shown only when `display.dataSource` is not
 * "snapshot"; it is omitted entirely otherwise (design §4.3).
 * @param {object} viewModel
 * @returns {void}
 */
export function openDetail(viewModel) {
  if (typeof document === "undefined") return; // no-op outside a browser
  if (!viewModel || typeof viewModel !== "object") return;

  // Tear down any already-open panel before building a new one.
  closeDetail();

  const vm = viewModel;
  const display = vm.display && typeof vm.display === "object" ? vm.display : {};
  const dataSource = display.dataSource === "live" ? "live" : "snapshot";

  const panel = document.createElement("aside");
  panel.className = "detail-panel is-open";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-label", "Token death record");
  panel.setAttribute("aria-hidden", "false");

  const backdrop = document.createElement("div");
  backdrop.className = "detail-backdrop";
  backdrop.addEventListener("click", closeDetail);
  panel.appendChild(backdrop);

  const content = document.createElement("div");
  content.className = "detail-content";

  const closeBtn = document.createElement("button");
  closeBtn.className = "detail-close";
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close detail");
  closeBtn.textContent = "\u00d7"; // ×
  closeBtn.addEventListener("click", closeDetail);
  content.appendChild(closeBtn);

  // Header: symbol (large) + name, plus a session-buried badge when set.
  const header = document.createElement("div");
  header.className = "detail-header";

  const symbol = document.createElement("div");
  symbol.className = "detail-symbol";
  symbol.textContent = toText(vm.symbol);
  header.appendChild(symbol);

  const name = document.createElement("div");
  name.className = "detail-name";
  name.textContent = toText(vm.name);
  header.appendChild(name);

  if (vm.sessionBuried === true) {
    const badge = document.createElement("span");
    badge.className = "detail-session-badge";
    badge.textContent = "Buried this session";
    header.appendChild(badge);
  }
  content.appendChild(header);

  // Full death record — all registry fields, then live metrics, then drop.
  const fields = document.createElement("dl");
  fields.className = "detail-fields";

  fields.appendChild(fieldRow("Chain", document.createTextNode(toText(vm.chain))));
  fields.appendChild(fieldRow("Contract", document.createTextNode(toText(vm.contract))));
  fields.appendChild(fieldRow("Cause", document.createTextNode(toText(vm.cause))));
  fields.appendChild(fieldRow("RIP date", document.createTextNode(toText(vm.ripDate))));
  fields.appendChild(fieldRow("Epitaph", document.createTextNode(toText(vm.epitaph))));
  fields.appendChild(fieldRow("Source", linkOrDash(vm.sourceUrl)));

  // Live price/liquidity/market-cap from viewModel.display.
  fields.appendChild(fieldRow("Price (USD)", document.createTextNode(formatUsd(display.priceUsd))));
  fields.appendChild(fieldRow("Liquidity (USD)", document.createTextNode(formatUsd(display.liquidityUsd))));
  fields.appendChild(fieldRow("Market cap (USD)", document.createTextNode(formatUsd(display.marketCapUsd))));

  // Death drop (em dash when null/unknown).
  fields.appendChild(fieldRow("Death drop", document.createTextNode(formatDropPct(display.deathDropPct))));

  // DexScreener link — shown only when NOT snapshot-only; omitted entirely
  // when dataSource === "snapshot" (design §4.3).
  if (dataSource !== "snapshot") {
    fields.appendChild(fieldRow("DexScreener", linkOrDash(display.dexScreenerUrl)));
  }

  content.appendChild(fields);
  panel.appendChild(content);
  document.body.appendChild(panel);

  // Also close when the click lands on the panel itself (the dimmed area
  // around the content) — robust whether or not the backdrop is sized yet.
  panel.addEventListener("click", (event) => {
    if (event.target === panel) closeDetail();
  });

  // Esc closes. The listener is removed in closeDetail().
  document.addEventListener("keydown", onEsc);

  panelEl = panel;

  // Move focus to the close button so keyboard users can dismiss easily.
  try {
    closeBtn.focus();
  } catch (err) {
    // focus() may be a no-op if the element is not focusable; ignore.
  }
}

/**
 * Close the detail panel. Removes the panel (and its backdrop, which is a
 * child of it) from the DOM and detaches the Esc key listener.
 * @returns {void}
 */
export function closeDetail() {
  if (typeof document !== "undefined") {
    document.removeEventListener("keydown", onEsc);
  }
  if (panelEl && panelEl.parentNode) {
    panelEl.parentNode.removeChild(panelEl);
  }
  panelEl = null;
}

// render.js — graveyard scene + tombstone card rendering (design §3.5, T5).
// Initial render uses snapshot data so the page is never blank and tests can
// run offline; re-render only changed tombstones + stats as live data lands.
//
// All card text is set via DOM textContent (never innerHTML), so untrusted
// registry values (symbol/name/cause/...) are escaped by the DOM and cannot
// inject markup.

import { openDetail } from "./detail.js";

const EM_DASH = "\u2014";

/**
 * Coerce any value to a safe plain string for DOM textContent.
 * @param {*} value
 * @returns {string}
 */
function toText(value) {
  return value == null ? "" : String(value);
}

/**
 * Format a USD price for display. Returns an em dash when the value is not a
 * finite number, so a missing price never renders as "undefined" or "NaN".
 * @param {*} priceUsd
 * @returns {string}
 */
function formatPrice(priceUsd) {
  if (typeof priceUsd !== "number" || !Number.isFinite(priceUsd)) {
    return EM_DASH;
  }
  if (priceUsd === 0) return "$0";
  // Fixed notation up to 12 decimals (covers the tiny memecoin prices), then
  // strip trailing zeros and a dangling decimal point.
  const str = priceUsd.toFixed(12).replace(/0+$/, "").replace(/\.$/, "");
  return "$" + str;
}

/**
 * Format the death-drop percentage. Returns an em dash when the value is null
 * or not a finite number, so a missing drop never renders as "null%" or "NaN%".
 * @param {*} dropPct
 * @returns {string}
 */
function formatDropPct(dropPct) {
  if (typeof dropPct !== "number" || !Number.isFinite(dropPct)) {
    return EM_DASH;
  }
  const rounded = Math.round(dropPct * 10) / 10;
  return rounded + "%";
}

/**
 * Render the grid of tombstone cards from the view model list into the
 * graveyard container. Clears the container first, then appends one card per
 * view model (one fragment insertion keeps it a single reflow). DOM-only: no
 * innerHTML with untrusted data.
 * @param {Array} viewModels
 * @param {HTMLElement} container
 * @returns {void}
 */
export function renderGraveyard(viewModels, container) {
  if (!container) return;
  container.textContent = "";
  const list = Array.isArray(viewModels) ? viewModels : [];
  const frag = document.createDocumentFragment();
  for (const vm of list) {
    frag.appendChild(renderTombstone(vm));
  }
  container.appendChild(frag);
}

/**
 * Build a single tombstone card element for one view model. Shows: symbol
 * (large), name, cause badge, RIP date, last price with a live/snapshot
 * dataSource badge, and the death-drop % (em dash when unknown). All text is
 * set via textContent so registry values are escaped.
 * @param {object} viewModel
 * @returns {HTMLElement}
 */
export function renderTombstone(viewModel) {
  const vm = viewModel && typeof viewModel === "object" ? viewModel : {};
  const display = vm.display && typeof vm.display === "object" ? vm.display : {};
  const dataSource = display.dataSource === "live" ? "live" : "snapshot";

  const card = document.createElement("article");
  card.className = "tombstone";
  if (vm.id != null) card.dataset.id = toText(vm.id);

  // Symbol (large).
  const symbol = document.createElement("div");
  symbol.className = "tombstone-symbol";
  symbol.textContent = toText(vm.symbol);
  card.appendChild(symbol);

  // Name.
  const name = document.createElement("div");
  name.className = "tombstone-name";
  name.textContent = toText(vm.name);
  card.appendChild(name);

  // Cause badge.
  const cause = document.createElement("span");
  cause.className = "tombstone-cause";
  cause.dataset.cause = toText(vm.cause);
  cause.textContent = toText(vm.cause);
  card.appendChild(cause);

  // RIP date.
  const rip = document.createElement("time");
  rip.className = "tombstone-rip";
  if (vm.ripDate != null) rip.dateTime = toText(vm.ripDate);
  rip.textContent = toText(vm.ripDate);
  card.appendChild(rip);

  // Last price + dataSource badge.
  const priceRow = document.createElement("div");
  priceRow.className = "tombstone-price-row";

  const price = document.createElement("span");
  price.className = "tombstone-price";
  price.textContent = formatPrice(display.priceUsd);
  priceRow.appendChild(price);

  const badge = document.createElement("span");
  badge.className = "tombstone-badge tombstone-badge-" + dataSource;
  badge.dataset.dataSource = dataSource;
  badge.textContent = dataSource;
  priceRow.appendChild(badge);

  card.appendChild(priceRow);

  // Death-drop % (em dash when null/unknown).
  const drop = document.createElement("div");
  drop.className = "tombstone-drop";
  drop.textContent = formatDropPct(display.deathDropPct);
  card.appendChild(drop);

  // Click (or keyboard) opens the full death record in the detail panel
  // (design §3.6, T6). Each card captures its own view model in this closure.
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.addEventListener("click", () => openDetail(viewModel));
  card.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openDetail(viewModel);
    }
  });

  return card;
}

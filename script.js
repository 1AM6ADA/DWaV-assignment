/**
 * script.js — The Film Vault
 *
 * Responsibilities:
 *  1. Fetch ./films.json and handle network / parse errors gracefully.
 *  2. Render all films into the <tbody> of #filmsTable.
 *  3. Live search: filter rows as the user types.
 *  4. Column sorting: click a <th> to sort ascending, click again for
 *     descending. Box-office sorts numerically; all other columns sort
 *     as strings (case-insensitive).
 *  5. Filter panel:
 *       • Country    — dropdown, options built from dataset
 *       • Decade     — pill buttons, generated from dataset years
 *       • Box Office — static preset range pills
 *     All three filters combine with AND logic (a film must pass all).
 *  6. Active-filter badge on the toggle button + "Clear all" button.
 *
 * No external libraries — vanilla JS only.
 */

/* ================================================================
   STATE
================================================================ */

/** @type {FilmRecord[]} Full dataset loaded from films.json */
let allFilms = [];

/** Current sort state */
let sortState = { col: null, dir: "asc" };

/** Current search query (lower-cased) */
let searchQuery = "";

/**
 * Active filter values.
 *
 * country  — "" means "all"; otherwise an exact country name string.
 * decade   — null means "all"; otherwise a number like 1990 (= 1990–1999).
 * box      — "all" means no restriction; otherwise "min-max" in $M, e.g. "100-500".
 */
let filters = {
  country: "",
  decade:  null,
  box:     "all",
};


/* ================================================================
   DOM REFERENCES
================================================================ */
const tbody          = document.getElementById("filmsBody");
const tableWrap      = document.getElementById("tableWrap");
const loadingState   = document.getElementById("loadingState");
const errorState     = document.getElementById("errorState");
const errorMessage   = document.getElementById("errorMessage");
const statsLabel     = document.getElementById("statsLabel");
const searchInput    = document.getElementById("searchInput");
const searchClear    = document.getElementById("searchClear");
const noResults      = document.getElementById("noResults");
const thead          = document.querySelector("#filmsTable thead tr");

// Filter panel elements
const filterToggle   = document.getElementById("filterToggle");
const filterDrawer   = document.getElementById("filterDrawer");
const filterBadge    = document.getElementById("filterBadge");
const countrySelect  = document.getElementById("countrySelect");
const decadePills    = document.getElementById("decadePills");
const boxPills       = document.getElementById("boxPills");
const clearAllBtn    = document.getElementById("clearAllFilters");


/* ================================================================
   1. DATA FETCHING
================================================================ */

/**
 * Loads films.json, populates everything, then wires up all controls.
 * Shows an inline error message if anything goes wrong.
 */
async function init() {
  try {
    const response = await fetch("./films.json");

    // Non-2xx HTTP → treat as an error (e.g. 404)
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} — ${response.statusText}`);
    }

    // SyntaxError here if the file is malformed JSON
    allFilms = await response.json();

    hideLoading();
    showTable();

    // Build filter UI from the loaded data before first render
    buildCountryDropdown();
    buildDecadePills();

    renderTable();
    wireSearch();
    wireSortHeaders();
    wireFilterPanel();

  } catch (err) {
    hideLoading();
    showError(err.message);
  }
}


/* ================================================================
   2. RENDERING
================================================================ */

/**
 * Applies ALL active filters + search query + sort to `allFilms`,
 * then re-renders the <tbody>.  Called on every user interaction.
 */
function renderTable() {
  // ── 2a. Filter ────────────────────────────────────────────────
  const filtered = allFilms.filter(film => {
    // Search query: matches title, director, country, or year
    if (searchQuery) {
      const haystack = [
        film.title, film.director, film.country, String(film.release_year)
      ].join(" ").toLowerCase();
      if (!haystack.includes(searchQuery)) return false;
    }

    // Country filter (exact match)
    if (filters.country && film.country !== filters.country) return false;

    // Decade filter: release_year must fall within [decade, decade+9]
    if (filters.decade !== null) {
      if (film.release_year < filters.decade ||
          film.release_year > filters.decade + 9) return false;
    }

    // Box-office tier filter: values stored in millions
    if (filters.box !== "all") {
      const [minM, maxM] = filters.box.split("-").map(Number);
      const valueM = film.box_office / 1_000_000;  // convert raw → millions
      if (valueM < minM || valueM > maxM) return false;
    }

    return true; // passed all checks
  });

  // ── 2b. Sort ──────────────────────────────────────────────────
  if (sortState.col) {
    filtered.sort((a, b) => {
      const col = sortState.col;

      // Numeric sort for box_office and release_year
      if (col === "box_office" || col === "release_year") {
        return sortState.dir === "asc"
          ? Number(a[col]) - Number(b[col])
          : Number(b[col]) - Number(a[col]);
      }

      // String sort (case-insensitive)
      const aVal = String(a[col]).toLowerCase();
      const bVal = String(b[col]).toLowerCase();
      if (aVal < bVal) return sortState.dir === "asc" ? -1 :  1;
      if (aVal > bVal) return sortState.dir === "asc" ?  1 : -1;
      return 0;
    });
  }

  // ── 2c. Stats label ───────────────────────────────────────────
  updateStats(filtered.length, allFilms.length);

  // ── 2d. Empty state ───────────────────────────────────────────
  if (filtered.length === 0) {
    tbody.innerHTML = "";
    noResults.hidden = false;
    return;
  }
  noResults.hidden = true;

  // ── 2e. Build rows ────────────────────────────────────────────
  const fragment = document.createDocumentFragment();
  filtered.forEach(film => {
    const tr = document.createElement("tr");
    tr.appendChild(makeTitleCell(film));
    tr.appendChild(makeYearCell(film));
    tr.appendChild(makeTextCell(film.director, "col-director"));
    tr.appendChild(makeBoxOfficeCell(film));
    tr.appendChild(makeCountryCell(film));
    fragment.appendChild(tr);
  });

  tbody.innerHTML = "";
  tbody.appendChild(fragment);
}


/* ── Cell builders ─────────────────────────────────────────────── */

function makeTitleCell(film) {
  const td = document.createElement("td");
  td.className = "col-title";
  if (film.wikipedia_url) {
    const a = document.createElement("a");
    a.href = film.wikipedia_url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = film.title;
    a.className = "film-title-link";
    a.title = `Open "${film.title}" on Wikipedia`;
    td.appendChild(a);
  } else {
    td.textContent = film.title;
  }
  return td;
}

function makeYearCell(film) {
  const td = document.createElement("td");
  td.className = "col-year";
  const span = document.createElement("span");
  span.className = "film-year";
  span.textContent = film.release_year ?? "—";
  td.appendChild(span);
  return td;
}

function makeTextCell(text, colClass) {
  const td = document.createElement("td");
  td.className = colClass;
  td.textContent = text ?? "—";
  return td;
}

function makeBoxOfficeCell(film) {
  const td = document.createElement("td");
  td.className = "col-box";
  const span = document.createElement("span");
  span.className = "film-box";
  span.textContent = film.box_office_raw || formatCurrency(film.box_office);
  td.appendChild(span);
  return td;
}

function makeCountryCell(film) {
  const td = document.createElement("td");
  td.className = "col-country";
  const badge = document.createElement("span");
  badge.className = "film-country";
  badge.textContent = film.country ?? "—";
  td.appendChild(badge);
  return td;
}


/* ================================================================
   3. FILTER PANEL — BUILD
================================================================ */

/**
 * Populates the Country <select> with one <option> per unique country
 * found in the dataset, sorted alphabetically.
 */
function buildCountryDropdown() {
  const countries = [...new Set(allFilms.map(f => f.country).filter(Boolean))].sort();
  countries.forEach(c => {
    const opt = document.createElement("option");
    opt.value = c;
    opt.textContent = c;
    countrySelect.appendChild(opt);
  });
}

/**
 * Generates one pill button per decade present in the dataset.
 * Decades are derived by flooring each release_year to the nearest 10,
 * then de-duplicated and sorted.
 *
 * Example: years [1994, 2001, 2008, 1985] → decades [1980, 1990, 2000]
 */
function buildDecadePills() {
  const decades = [
    ...new Set(allFilms.map(f => Math.floor(f.release_year / 10) * 10))
  ].sort((a, b) => a - b);

  decades.forEach(decade => {
    const btn = document.createElement("button");
    btn.className = "pill";
    btn.dataset.decade = decade;          // used in the click handler
    btn.textContent = `${decade}s`;       // e.g. "1990s"
    btn.setAttribute("aria-pressed", "false");
    decadePills.appendChild(btn);
  });
}


/* ================================================================
   4. FILTER PANEL — WIRE EVENTS
================================================================ */

function wireFilterPanel() {
  // ── Toggle drawer open / closed ───────────────────────────────
  filterToggle.addEventListener("click", () => {
    const isOpen = filterDrawer.classList.contains("filter-drawer--open");
    toggleDrawer(!isOpen);
  });

  // ── Country dropdown ──────────────────────────────────────────
  countrySelect.addEventListener("change", () => {
    filters.country = countrySelect.value;
    syncFilterUI();
    renderTable();
  });

  // ── Decade pills (event-delegated to the container) ───────────
  decadePills.addEventListener("click", e => {
    const btn = e.target.closest(".pill");
    if (!btn) return;

    const decade = Number(btn.dataset.decade);

    // Toggle: clicking the already-active decade clears it
    if (filters.decade === decade) {
      filters.decade = null;
      btn.classList.remove("active");
      btn.setAttribute("aria-pressed", "false");
    } else {
      // Deactivate all decade pills, activate the clicked one
      decadePills.querySelectorAll(".pill").forEach(p => {
        p.classList.remove("active");
        p.setAttribute("aria-pressed", "false");
      });
      filters.decade = decade;
      btn.classList.add("active");
      btn.setAttribute("aria-pressed", "true");
    }

    syncFilterUI();
    renderTable();
  });

  // ── Box-office tier pills ─────────────────────────────────────
  boxPills.addEventListener("click", e => {
    const btn = e.target.closest(".pill");
    if (!btn) return;

    // Deactivate all, activate clicked
    boxPills.querySelectorAll(".pill").forEach(p => p.classList.remove("active"));
    btn.classList.add("active");

    filters.box = btn.dataset.box;  // e.g. "100-500" or "all"
    syncFilterUI();
    renderTable();
  });

  // ── "Clear all filters" button ────────────────────────────────
  clearAllBtn.addEventListener("click", () => {
    resetFilters();
    renderTable();
  });
}


/* ================================================================
   5. FILTER UTILITIES
================================================================ */

/**
 * Opens or closes the filter drawer with a CSS height transition.
 * @param {boolean} open
 */
function toggleDrawer(open) {
  if (open) {
    filterDrawer.hidden = false;
    // rAF ensures the element is in the DOM before adding the transition class
    requestAnimationFrame(() => filterDrawer.classList.add("filter-drawer--open"));
    filterDrawer.setAttribute("aria-hidden", "false");
    filterToggle.setAttribute("aria-expanded", "true");
  } else {
    filterDrawer.classList.remove("filter-drawer--open");
    filterDrawer.setAttribute("aria-hidden", "true");
    filterToggle.setAttribute("aria-expanded", "false");
    // Hide after CSS transition completes (320 ms in style.css)
    setTimeout(() => { filterDrawer.hidden = true; }, 330);
  }
}

/**
 * Resets all filter state and syncs controls back to defaults.
 * Does NOT call renderTable() — caller must do that.
 */
function resetFilters() {
  filters.country = "";
  filters.decade  = null;
  filters.box     = "all";

  countrySelect.value = "";

  decadePills.querySelectorAll(".pill").forEach(p => {
    p.classList.remove("active");
    p.setAttribute("aria-pressed", "false");
  });

  // Mark "Any" as active in the box-office pills
  boxPills.querySelectorAll(".pill").forEach(p => {
    p.classList.toggle("active", p.dataset.box === "all");
  });

  syncFilterUI();
}

/**
 * Counts active filters, updates the badge number, and shows/hides
 * the "Clear all" button.
 */
function syncFilterUI() {
  let count = 0;
  if (filters.country)         count++;
  if (filters.decade !== null) count++;
  if (filters.box !== "all")   count++;

  filterBadge.textContent = count;
  filterBadge.hidden = count === 0;
  clearAllBtn.hidden = count === 0;
}


/* ================================================================
   6. SEARCH
================================================================ */

function wireSearch() {
  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value.trim().toLowerCase();
    searchClear.hidden = searchQuery === "";
    renderTable();
  });

  searchClear.addEventListener("click", () => {
    searchInput.value = "";
    searchQuery = "";
    searchClear.hidden = true;
    searchInput.focus();
    renderTable();
  });
}


/* ================================================================
   7. SORTING
================================================================ */

function wireSortHeaders() {
  thead.querySelectorAll("th[data-col]").forEach(th => {
    th.addEventListener("click", () => {
      const col = th.dataset.col;
      if (sortState.col === col) {
        sortState.dir = sortState.dir === "asc" ? "desc" : "asc";
      } else {
        sortState.col = col;
        sortState.dir = "asc";
      }
      updateSortArrows();
      renderTable();
    });
  });
}

function updateSortArrows() {
  thead.querySelectorAll("th[data-col]").forEach(th => {
    th.classList.remove("sort-asc", "sort-desc");
    if (th.dataset.col === sortState.col) {
      th.classList.add(sortState.dir === "asc" ? "sort-asc" : "sort-desc");
    }
  });
}


/* ================================================================
   8. UI STATE HELPERS
================================================================ */

function hideLoading()  { loadingState.hidden = true; }
function showTable()    { tableWrap.hidden = false; }

function showError(message) {
  errorMessage.textContent = message;
  errorState.hidden = false;
  statsLabel.textContent = "Failed to load";
}

function updateStats(visible, total) {
  statsLabel.innerHTML = visible === total
    ? `<strong>${total}</strong> films`
    : `<strong>${visible}</strong> of <strong>${total}</strong> films`;
}


/* ================================================================
   9. UTILITIES
================================================================ */

/**
 * Formats a raw number as a dollar amount with commas.
 * Fallback when box_office_raw is absent.
 * @param {number} value
 * @returns {string}
 */
function formatCurrency(value) {
  if (value == null || isNaN(value)) return "—";
  return "$" + Number(value).toLocaleString("en-US");
}


/* ================================================================
   JSDoc typedef (IDE hint — stripped at runtime)
================================================================ */
/**
 * @typedef {Object} FilmRecord
 * @property {number} id
 * @property {string} title
 * @property {number} release_year
 * @property {string} director
 * @property {number} box_office
 * @property {string} box_office_raw
 * @property {string} country
 * @property {string} wikipedia_url
 */


/* ================================================================
   ENTRY POINT
================================================================ */
document.addEventListener("DOMContentLoaded", init);

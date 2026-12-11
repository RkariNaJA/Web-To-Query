// ── Theme ───────────────────────────────────────────────────────────
// Light/dark follows the OS (prefers-color-scheme) — no in-app switch.
// Space is the one opt-in theme, remembered in po_space. po_theme mirrors
// whatever is applied, because reports.js reads it to theme its exports.
const systemLight = window.matchMedia('(prefers-color-scheme: light)');

function applyAppearance() {
  const theme = localStorage.getItem('po_space') === '1'
    ? 'space'
    : (systemLight.matches ? 'light' : 'dark');
  if (theme === 'dark') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('po_theme', theme);
  const btn = document.getElementById('space-theme-btn');
  if (btn) btn.setAttribute('aria-pressed', String(theme === 'space'));
}

function toggleSpaceTheme() {
  if (localStorage.getItem('po_space') === '1') localStorage.removeItem('po_space');
  else localStorage.setItem('po_space', '1');
  applyAppearance();
}

// Carry over a Space choice saved by earlier builds (they kept it in po_theme).
if (localStorage.getItem('po_theme') === 'space') localStorage.setItem('po_space', '1');
systemLight.addEventListener('change', applyAppearance);
applyAppearance();

// ── State ──────────────────────────────────────────────────────────
let mode = 'search';
let history = [];
let lastListRows = [];
let lastCheckRows = [];
let lastCountRows = [];
let lastSearchRows = [];
let lastPackrollRows = [];
let lastPackrollQueriedPOs = [];
let lastItemRows = [];
let lastUnitRows = [];
let lastCompareData = { stagingRows: [], axRows: [] };
let lastSearchDBCData = { header: [], lines: [] };
let lastCompareDBC = { stagingRows: [], dbcLines: [] };
let cfg = {
  webhook: localStorage.getItem('po_webhook') || '',
  auth: localStorage.getItem('po_auth') || ''
};

const MODES = {
  search: { label: 'SEARCH BOTPO (STAGING)', tagClass: 'tag-search', navClass: 'active-search' },
  find: { label: 'SEARCH PO (STAGING)', tagClass: 'tag-find', navClass: 'active-find' },
  list: { label: 'ERROR PO', tagClass: 'tag-list', navClass: 'active-list' },
  count: { label: 'PO LINE (AX)', tagClass: 'tag-count', navClass: 'active-count' },
  update: { label: 'PACK / ROLL', tagClass: 'tag-update', navClass: 'active-update' },
  packroll: { label: 'QTY PACK/ROLL', tagClass: 'tag-packroll', navClass: 'active-packroll' },
  compare: { label: 'COMPARE STG vs PO AX', tagClass: 'tag-compare', navClass: 'active-compare' },
  check: { label: 'BOTPO CHECKING', tagClass: 'tag-check', navClass: 'active-check' },
  updatestaging: { label: 'UPDATE STAGING STATUS', tagClass: 'tag-updatestaging', navClass: 'active-updatestaging' },
  searchdbc: { label: 'SEARCH PO DBC', tagClass: 'tag-searchdbc', navClass: 'active-searchdbc' },
  comparedbc: { label: 'COMPARE STG vs PO DBC', tagClass: 'tag-comparedbc', navClass: 'active-comparedbc' },
  item: { label: 'CHECK ITEM ON AX', tagClass: 'tag-item', navClass: 'active-item' },
  unit: { label: 'CHECK UNIT ON AX', tagClass: 'tag-unit', navClass: 'active-unit' }
};

// Wire queryType per mode, where the mode key and the n8n branch name differ only
// in spelling. The `find` mode posts 'Find' — capital F, the exact value its n8n
// Switch branch matches on — while the key stays lowercase like every other mode.
const QUERY_TYPES = { find: 'Find' };

// `find` renders exactly like `search` — same columns, summary cards and filters.
// Only one mode is on screen at a time, so both share #search-tbody and
// applySearchFilter() instead of duplicating the render logic.
function isStagingSearch(m = mode) {
  return m === 'search' || m === 'find';
}

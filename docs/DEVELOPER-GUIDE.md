# Web-To-Query — Developer Guide

> The technical guide: the file layout, all thirteen modes and the `queryType` contract, the
> request body per mode, the n8n workflow on the other end of it, the localStorage keys, and what to
> touch when adding a mode. For a short overview of what this is, see the **[README](../README.md)**.

A purchase-order query dashboard. Every mode posts a JSON body to one **n8n webhook**, which runs the
matching SQL against MSSQL and returns rows the page renders into a table. The browser holds no
database credentials and sends no SQL — n8n owns the connection strings and picks the statement
from the `queryType` it is given. (The page does hold each statement as display text for the SQL
preview; see **mode.js / sqlPreview**. It is never transmitted.)

Three databases are reachable through it: **Staging**, **AX**, and **DBC**.

---

## Quick start

**Final Version** — no build step, no install:

```
open "Final Version/index.html"
```

Then click the **gear icon** and paste your n8n webhook URL. Nothing works until that is set.

**React port** — needs Node:

```bash
cd po-query-react
npm install
npm run dev
```

---

## Structure

```
Web-To-Query/
├─ Final Version/        ★ the app in use — plain JS, no bundler
│  ├─ index.html            markup + the grouped sidebar that defines mode order
│  ├─ js/                   14 modules, loaded as plain scripts (no imports)
│  │  ├─ core.js               MODES table, QUERY_TYPES, appearance (system + Space), shared state
│  │  ├─ init.js               boot; restores the last mode (defaults to search)
│  │  ├─ config.js             webhook + auth settings, persisted to localStorage
│  │  ├─ mode.js               per-mode query-bar layout and field labels
│  │  ├─ query.js              Run Query — dispatches per mode, incl. the two parallel compares
│  │  ├─ utils.js              fetchQuery(): builds the request body, throws on non-2xx
│  │  ├─ render-results.js     the standard results table
│  │  ├─ render-dbc.js         DBC header + lines (two tables)
│  │  ├─ render-compare.js     Staging vs AX side by side
│  │  ├─ render-comparedbc.js  Staging vs DBC side by side
│  │  ├─ filters.js            per-column filtering
│  │  ├─ export.js             export the current table to .xlsx
│  │  ├─ history.js            past queries, kept client-side
│  │  └─ reports.js            full-error popup + the Error / Unit / BotPO summary windows
│  ├─ css/                  13 stylesheets, one per area. variables.css holds
│  │                        the dark tokens; theme.css (light) and
│  │                        space-theme.css re-declare tokens + a few
│  │                        overrides. table-legibility.css is additive and
│  │                        MUST load last to win on equal specificity
│  └─ Version 1/            an earlier snapshot of this app
├─ po-query-react/       React + Vite port, at feature parity
│  └─ src/reports/index.js  the same reports.js, synced by hand (see Notes)
├─ Version/              standalone HTML prototypes, V1.2 → V3
├─ README.md            GitHub landing page: what the tool does, for anyone
└─ docs/
   ├─ DEVELOPER-GUIDE.md   this file
   └─ images/              only committed images live here — raw/ is gitignored,
                           so never link a README or this guide into raw/
```

---

## Modes

Thirteen, in sidebar order, under four group headings. The sidebar label is short because the
group heading supplies the rest ("Check on AX › Item"); the results tag uses the full name from
`MODES` in `core.js`. `queryType` is what n8n receives and switches on.

| # | Group | Mode key | Sidebar label | Results tag (`MODES`) | `queryType` sent |
| - | ----- | -------- | ------------- | --------------------- | ---------------- |
| 1 | Search | `search` | BotPO (Staging) | SEARCH BOTPO (STAGING) | `search` |
| 2 | Search | `find` | PO (Staging) | SEARCH PO (STAGING) | **`Find`** — not the mode key |
| 3 | Search | `searchdbc` | PO (DBC) | SEARCH PO DBC | `searchdbc` |
| 4 | Check on AX | `count` | PO Line | PO LINE (AX) | `count` |
| 5 | Check on AX | `item` | Item | CHECK ITEM ON AX | `item` |
| 6 | Check on AX | `unit` | Unit | CHECK UNIT ON AX | `unit` |
| 7 | Check on AX | `update` | Pack / Roll | PACK / ROLL | `update` |
| 8 | Check on AX | `packroll` | QTY Pack/Roll | QTY PACK/ROLL | `packroll` |
| 9 | Compare | `compare` | Staging vs AX | COMPARE STG vs PO AX | **two calls:** `search` + `count`, plus `Find` if staging comes back empty |
| 10 | Compare | `comparedbc` | Staging vs DBC | COMPARE STG vs PO DBC | **two calls:** `search` + `searchdbc` |
| 11 | Actions | `list` | Error PO | ERROR PO | `list` |
| 12 | Actions | `check` | BotPO Checking | BOTPO CHECKING | `check` |
| 13 | Actions | `updatestaging` | Update Staging Status | UPDATE STAGING STATUS | `updatestaging` |

The two **compare** modes are the only ones that fire more than one request; both run in parallel and
render once both resolve.

### A mode key is not always its `queryType`

`queryType` is the **only** thing the webhook sees, so it is what separates two modes that look alike.
`search` and `find` query the same staging table and render through the same code; what makes them
different questions is the value they post.

`QUERY_TYPES` in `js/core.js` maps the modes whose wire value differs from their key, and
`js/query.js` sends `QUERY_TYPES[mode] || mode`. Today it holds one entry — `find` posts `Find`,
capital F, because that is what its n8n Switch branch matches on. The key stays lowercase so element
ids and CSS classes (`nav-find`, `.tag-find`, `.history-dot.find`) follow the same shape as every
other mode.

> ⚠️ **Never give two modes the same `queryType`.** n8n cannot tell them apart and routes both to
> whichever branch matches first, so the second tab silently returns the first one's data. `find`
> shipped posting `search` and did exactly that until it was given its own value.

### Request body

`fetchQuery()` in `js/utils.js` sends:

```json
{ "queryType": "<mode>", "searchKeyword": "<the input>", "...extra": "per-mode fields" }
```

Only three modes add extra fields:

| Mode | Extra fields |
| ---- | ------------ |
| `item` | `inventSizeId`, `inventColorId`, `inventStyleId`, `dataAreaId` |
| `unit` | `dataAreaId` |
| `updatestaging` | an execution ID alongside the PO number |

`searchdbc` is the one non-flat response — `{ success, header, lines, totalHeaderRows, totalLineRows }`
— which is why it gets its own renderer.

### An empty result arrives as one empty row

Every `Format …` node emits at least one item, so a query that matched **nothing** answers:

```json
{ "success": true, "queryType": "search", "totalRows": 1, "rows": [{}] }
```

`totalRows: 1`, and one object with no keys. **That is no data, not one row.** `fetchQuery()` drops
it — `isBlankRow()` in [`js/utils.js`](../Final%20Version/js/utils.js) filters out any row with no
keys, or with every value `null`, `undefined` or blank — so every caller sees `rows: []` and
`rows.length` can be trusted as a row count.

One near-miss is worth knowing, because it is *not* blank:

| Query | Response when nothing matched | Stripped? |
| ----- | ----------------------------- | --------- |
| staging — `search`, `Find` | `[{}]` | yes, by `isBlankRow()` |
| AX — `count` | `[{ "TOTAL_QTY": 0, "TOTAL_NET_AMOUNT": 0 }]` | no — real zeroes, but no `LINENUMBER` |

The compare dispatch drops that totals-only row itself, by keeping only AX rows that carry a
`LINENUMBER`. Without it, a PO that never reached AX renders a phantom **AX Only** line `0` instead
of an empty AX side — the exact case the tab exists to catch.

### Compare's staging fallback

`compare` asks `search` for the staging side, whose SQL filters `EXECUTIONID LIKE 'BotPO%'`. A PO
loaded into staging by an execution named anything else matches nothing there, so
[`js/query.js`](../Final%20Version/js/query.js) re-asks with `Find` and compares that against AX:

```
search + count (parallel)  →  search rows empty?  →  Find  →  renderCompare(stagingRows, axLines, po, source)
```

`renderCompare()` takes the source as its fourth argument and the results header reads
`(via SEARCH BOTPO)` or `(via SEARCH PO — fallback)`, so which query answered is always on screen.

> ⚠️ **The fallback depends on blank-row stripping.** It fires only when the BotPO rows are empty,
> and before `isBlankRow()` existed the `[{}]` row counted as one — so the fallback never ran and the
> tab compared a real AX line against a staging row whose every field was `0` / `—`. It read as a
> total mismatch rather than as *no BotPO staging data*. Any change that lets a blank row back
> through reintroduces that exact bug.

---

## The n8n side

The workflow that receives all of the above, **Web - MSSQL Database Query**:

![The n8n workflow: one webhook, a Switch on queryType, one query branch per mode, one response](images/n8n-workflow.jpg)

The shape is one entry and one exit with a fan-out between them:

```
Webhook → Parse Web Request → Parse Query Intent → Route by Query Type ─┬→ Execute Query → Format ─┐
                                                   (Switch, mode: Rules) ├→ Execute Query → Format ─┤→ Respond to Webhook
                                                                        └→ … one pair per mode …  ─┘
```

- **`Route by Query Type`** is the routing table. It switches on `queryType`, so that value *is* the
  question — see [A mode key is not always its `queryType`](#a-mode-key-is-not-always-its-querytype).
- **Each branch is a pair**: an `Execute Query` node holding the SQL for that mode, and a Code node
  reshaping the rows into what the renderer expects. The `Format …` nodes are why the frontend can
  assume a flat `rows` array for every mode except `searchdbc`.
- **The SQL lives in those nodes**, against Staging, AX or DBC. This is the whole reason the browser
  needs no credentials — it names a mode, n8n owns the statement.
- **The Switch ends in a `Fallback` output.** An unrecognised `queryType` does not error; it takes
  Fallback and the tab renders an empty or useless result. A mode that silently returns nothing is
  the symptom to look for.

### Adding a mode, end to end

| Side | What to add |
| ---- | ----------- |
| n8n | a `Route by Query Type` output matching the new `queryType`, an `Execute Query`, a `Format` node, wired to `Respond to Webhook` |
| Frontend | a `MODES` entry, a nav item in `index.html`, a `sqlPreview` branch, a renderer or a reuse of one — plus a `QUERY_TYPES` entry if the wire value differs from the mode key |

> ⚠️ **The two sides are edited independently and nothing links them.** A mode whose `queryType` has
> no matching Switch output takes Fallback; a Switch branch nobody posts to is dead weight. Renaming
> either side breaks the pair silently — there is no build step that would catch it.

### Reading the Switch outputs

The canvas above shows **14 outputs**. Their labels are n8n *display names*, not the values they
match on, so the pairing below is inferred from the labels and has **not** been confirmed against
each rule's condition:

| Switch output | Looks like the mode | Note |
| ------------- | ------------------- | ---- |
| Search PO | `search` | |
| Search Error | `list` | |
| Search PO AX | `count` | |
| Update Bot | `update` | |
| Bot Checking | `check` | |
| Update Stagging | `updatestaging` | |
| QTY Pack/Roll | `packroll` | |
| PO DBC | `searchdbc` | |
| Check Item | `item` | |
| Check Unit | `unit` | |
| **PO-Stagging** | `find` → posts `Find` | 🔴 unconfirmed — see below |
| Today PO in D… | — | no tab posts to it |
| Today PO in AX | — | no tab posts to it |
| Fallback | — | catch-all |

> 🔴 **There is no output labelled `Find`, and the app posts `Find`.** Either the `PO-Stagging`
> branch's condition matches `Find` — in which case Search PO (Staging) routes correctly — or it does
> not, and that tab has been taking **Fallback**. Opening the Switch node settles it. Until then,
> treat Search PO (Staging) as unverified end to end.

---

## Features

- **Appearance follows the OS.** Dark or light comes from `prefers-color-scheme` and flips live when
  the system setting changes — there is no in-app light/dark switch. **Space** is the one opt-in
  theme (the ✦ Space button). `applyAppearance()` in `core.js` sets `data-theme` on `<html>`
  (absent = dark, `light`, or `space`).
- **Connection status** in the header reads *Ready* when a webhook is configured and *No webhook*
  (hollow yellow dot) when it isn't. It reflects configuration only — it does not ping n8n.
- **Excel export** of whatever the table currently shows, filters included.
- **Query history**, client-side only.
- **Per-column filters** on the wider result sets.
- **Full-error popup** for rows whose error text is too long for a cell.

### The summary windows (`reports.js`)

Four of them — `showFullError`, `showErrorSummary`, `showUnitSummary`, `showCheckSummary` — each
built as one big template literal and handed to a `window.open()` document. They are standalone
pages: their own `<style>`, their own copy of the data inlined as JSON, and their own filter and
render functions. Nothing from `js/` is in scope inside them.

`showCheckSummary` (BotPO Checking → **Error Summarize**) carries two cards, each with its own
filters and an Excel export that follows them:

| Card | Filters | Export |
| ---- | ------- | ------ |
| ITEM SUMMARY | **Item** | one row per item: `ITEM, Color, Color Name, SIZE, SEASON` |
| PO SUMMARY | **PO** and **Item** | one row per **item + season + colour**: `ITEM, PO, Color, Color Name, SIZE, SEASON`, with PO and SIZE comma-joined and deduplicated inside the row |

Every filter box takes **many values at once**: `poTerms()` splits on commas, semicolons and
whitespace, and a value matches if it contains *any* term. Both cards render their count live
(`2 items of 3`) and both clear buttons reset every box in their card.

⚠️ The PO Summary's item box is `#f-po-sum-item`, **not** `#f-item-sum` — that id belongs to the
ITEM SUMMARY filter directly above it. Because two boxes now drive one card, `renderPoSummary()` and
`renderItemSummary()` take **no arguments** and read their inputs from the DOM; passing a filter in
would only ever carry one of them.

### Colour name

`Color Name` comes from **`IVZ_ColorDesc_CT`**, collected per group alongside sizes and colours.

> 🔴 **It is not in the BotPO payload today.** The `check` query selects nine columns from
> `DMFPURCHLINEENTITY` and none of them is a colour description, so the column renders `-` until the
> n8n query adds it. Worth confirming whether `IVZ_ColorDesc_CT` is on `DMFPURCHLINEENTITY` or only
> on `PURCHLINE` — if the latter, the query needs a join, not just an extra field.

It is a **display field, never a grouping key**. Adding it to the key would split rows that the
colour id already groups together the moment one colour carried two spellings of its name.

Two things about the PO Summary export are easy to get wrong:

- It reads **`ALL_ROWS`, not `PO_DATA`**. `PO_DATA` rolls colours, sizes and seasons up per PO, so a
  colour can no longer be traced back to one season — grouping by item + season + colour needs the
  raw rows. The grouping key is `item||season||colour`; PO, SIZE and Color Name are joined within a
  group, and a missing value becomes `-`.
- It keeps rows by **PO *and* item** (`keep[po+'||'+item]`), not by PO alone. Filtering by item would
  otherwise export every item on a matching PO, including the ones filtered off screen.
- The card's header count and its red `PO: …` strip are **not static**. `renderPoSummary()` rewrites
  both, so they always show the filtered set.

---

## Configuration

Settings live in `localStorage`, not in a file — so they are **per browser**, and clearing site data
loses them:

| Key | Holds |
| --- | ----- |
| `po_webhook` | the n8n webhook URL |
| `po_auth` | auth token, if the webhook needs one |
| `po_mode` | last mode used, restored on reload |
| `po_space` | `1` when the Space theme is on; absent otherwise |
| `po_theme` | the theme **currently applied** (`dark` / `light` / `space`), written by `applyAppearance()` and read by `reports.js` to theme its popups. Not a preference — don't set it by hand |

> ⚠️ **`po_auth` is a token sitting in `localStorage`**, readable by any script running on the page.
> Acceptable for an internal tool on a trusted machine; not something to point at a webhook that
> reaches anything sensitive.

Because config is per browser, there is nothing to commit and no `.env` — which is also why this repo
carries no credentials at all.

---

## Notes

- **The React port is at feature parity** — all thirteen modes, the same filters, exports and report
  windows. Treat `Final Version` as the source of truth anyway: it is the one in daily use, and it is
  where changes land first.
- ⚠️ **`js/reports.js` and `po-query-react/src/reports/index.js` are the same file, synced by hand.**
  The React copy is the vanilla one with the four functions taking a `rows` parameter instead of
  reading a global, plus an import and a file-scoped `eslint-disable`. Change a report in one and
  port it to the other, or the two apps drift apart silently — nothing checks this.
- ⚠️ **`reports.js` is not the only hand-synced pair — the transport layer is one too.**
  `js/utils.js` and `po-query-react/src/utils.js` both define `getVal()`, `fmt()`, `isBlankRow()` and
  `fetchQuery()`, and both have to agree about what the webhook's answers *mean*. The React
  signature differs — it takes `webhook` and `auth` as its first two arguments, since there is no
  `cfg` global — but the bodies are otherwise the same code twice. The same goes for the dispatch:
  `js/query.js` and the `runQuery()` chain in `src/App.jsx` decide per mode what to fetch and what to
  hand the renderer.

  🔑 A bug in how a response is *interpreted* therefore lives in both apps, and fixing one leaves the
  other broken in a way no test or build catches. The blank-row bug did exactly that: `a790440` fixed
  `Final Version`, and the React port went on counting `rows: [{}]` as a row until `59d7244`. When you
  change what `fetchQuery()` returns, or what a mode does with it, **change both or note why not.**
- ⚠️ **Renaming a tab means editing two places.** The short sidebar label lives in `index.html`
  under its group heading; the full tag drawn on the results header lives in the `MODES` table in
  `js/core.js`. The two are deliberately worded differently (see the Modes table) but must still
  name the same thing. The React port keeps both in `src/constants.js` (`NAV_ITEMS` and `MODES`)
  and a third copy in `SearchTab.jsx` — and still uses the old flat, ungrouped labels.
- `js/` modules are **plain scripts, not ES modules** — they share globals and depend on the load
  order in `index.html`. Adding a file means adding a `<script>` tag.
- ⚠️ **Backslash escapes die inside the summary popups.** Their code lives in a template literal, so
  an escape the literal doesn't recognise silently loses its backslash: writing `/[\s,;]+/` ships
  `/[s,;]+/` to the browser — a regex that splits on the letter *s*. Double every backslash meant for
  the generated code (`/[\\s,;]+/`), and remember `\n` / `\t` are worse, becoming real newlines and
  tabs that break a regex literal outright. This does **not** show up in `node --check reports.js`,
  which only sees a string; it only shows up in a browser.
- ⚠️ **Re-rendered popup markup has to be re-themed.** Inside the report popups (not the main
  page — that is `applyAppearance()` in `core.js`), light and `space` are applied by `applyTheme()`
  walking `[style]` attributes and swapping the dark hex values — so any function that rewrites
  `innerHTML` (every filter re-render) must call `applyTheme(container)` afterwards, or that section
  snaps back to the dark palette.
- Adding a mode touches four places: `MODES` in `core.js`, the nav `<button>` in `index.html` (under
  the right group heading), the query-bar branch in `mode.js`, and the dispatch in `query.js`. No
  CSS is needed: every mode shares one active style (`.nav-item[aria-current="page"]`, set by
  `setMode()`) and one neutral `.tag`. The `tag-*` / `active-*` class names `MODES` still emits are
  harmless leftovers with no rules behind them.
- **Styling rules since the 2026-09 redesign** (Apple's HIG, applied as web principles):
  - *One colour, one meaning.* Blue (`--accent`) = interactive / selected; green = match / OK;
    red = mismatch / error; yellow = numbers / pending; purple = the compared-to source (AX or
    DBC); teal = diff. Modes get no hue of their own — don't reintroduce per-mode colours.
  - *Use tokens, not hex.* Every text token clears 4.5:1 on its surface in all three themes; the
    figures are commented in `variables.css` and `theme.css`. A new colour needs a dark, light and
    space value, and a contrast check in each.
  - *Nothing below `--fs-label` (11px).* The desktop floor is 10pt; 9–10px labels were the most
    common failure before the redesign.
  - *The one bold element* is the red margin bar on mismatched compare rows
    (`tr.row-mismatch td:first-child` in `results.css`) and on the verdict summary cards. It repeats
    the pinned column's `box-shadow`, so if you change `--pin-shadow` in `table-legibility.css`,
    check that rule too.
  - *Keyboard first.* Nav and history rows are `<button>`s; `:focus-visible` draws the ring
    (`base.css`). Don't turn clickable things back into `<div onclick>`.
  - *Motion is optional.* `base.css` zeroes animations under `prefers-reduced-motion`.
- `Version/` and `Final Version/Version 1/` are kept for reference. Neither is wired to anything.

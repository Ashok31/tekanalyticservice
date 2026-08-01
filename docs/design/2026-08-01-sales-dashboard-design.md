# Design Doc: Sales Dashboard from CSV Data

| Field | Value |
|-------|-------|
| **Date** | 2026-08-01 |
| **Author** | Claude (on behalf of chakra.urs@gmail.com) |
| **Requirement** | [REQ-011](../requirements/REQ-011-sales-dashboard-csv.md) |
| **Jira** | [SCRUM-6](https://teksystems-team-wwydvs1i.atlassian.net/browse/SCRUM-6) |
| **Confluence** | https://teksystems-team-wwydvs1i.atlassian.net/wiki/spaces/~61d7097f326554006c190f2f/pages/491534/analyticservice+Sales+Dashboard+from+CSV+Data |
| **Figma** | — (no Figma spec provided) |
| **Status** | Approved |

---

## Overview

`dashboard.html` is a single, self-contained static page. On load it fetches `data/sales_data.csv`,
parses it client-side with PapaParse, cleans two raw text fields, computes four KPIs and four
chart datasets from the cleaned rows, and re-derives all of them whenever a filter dropdown
changes. There is no backend, no build step, and no database involved.

---

## CSV columns used

`data/sales_data.csv` (728 data rows, one row per order line, `Order_Date`/`Month_Start` spanning
Jan–Dec 2025) has 25 columns. This is how the dashboard uses each one:

| Column | Used for |
|--------|----------|
| `Order_ID` | Orders KPI (`COUNT(DISTINCT Order_ID)`) |
| `Region_Raw` | Cleaned into `Region` — regional target-attainment chart, Region filter |
| `Sales_Channel_Raw` | Cleaned into `Sales_Channel` — return-rate-by-channel chart, Channel filter |
| `Product_Category` | Category revenue donut, Category filter |
| `Return_Flag` (`Yes`/`No`) | Return Rate KPI, return-rate-by-channel chart |
| `Net_Revenue` | Net Revenue KPI, monthly revenue trend chart, regional target-attainment actuals |
| `Profit` | Profit KPI |
| `Month_Start` (Excel serial date, 1 value per calendar month) | X-axis grouping key for the monthly revenue trend chart |
| `Include_In_Analysis` (`Yes`/`No`) | Row-inclusion gate for every KPI/chart (see below) |
| `Data_Quality_Flag` | Not shown in UI; informs the skipped-rows count |
| `Order_Date`, `State`, `Product`, `Salesperson`, `Customer_Type`, `Units`, `Unit_Price`, `Discount_Pct`, `Unit_Cost`, `Customer_Rating`, `Gross_Sales`, `Total_Cost`, `Margin_Pct` | Not used by v1 (out of scope per REQ-011) |
| `Clean_Region`, `Clean_Channel` | **Not used** — see "Decisions" below |

### Row inclusion (resolves REQ-011 open question)

The CSV already flags data-quality problems (`Data_Quality_Flag` ∈ `OK`, `DUPLICATE`,
`MISSING RATING`, `MISSING SALESPERSON`, `HIGH DISCOUNT`, `INVALID RATING`) and rolls them up
into a single boolean, `Include_In_Analysis`. The dashboard uses `Include_In_Analysis === "Yes"`
as the sole gate for whether a row counts toward KPIs and charts. Rows where it is `"No"`
(currently the 8 exact-duplicate order rows in the dataset) are excluded and counted in the
"N rows skipped" indicator (AC-8), rather than re-deriving inclusion from missing-field checks.

---

## Cleaning logic — `Region_Raw` / `Sales_Channel_Raw`

Base step, per REQ-011 and the SCRUM-6 description: **trim whitespace, then title-case.**
On top of that, an alias-normalization pass collapses known abbreviations/synonyms so the
dashboard's own cleaning (computed independently from `Clean_Region`/`Clean_Channel`, per the
"Decision" below) still lands on the same canonical 4 regions / 3 channels.

```js
const REGION_ALIASES = { E: 'East', N: 'North', S: 'South', W: 'West' };
const CHANNEL_ALIASES = { 'Direct Sales': 'Direct', Reseller: 'Partner', 'E-commerce': 'Online' };

function titleCase(raw) {
  return raw
    .trim()
    .toLowerCase()
    .split(' ')
    .filter(Boolean)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function cleanRegion(raw) {
  const titled = titleCase(raw);
  return REGION_ALIASES[titled] || titled;
}

function cleanChannel(raw) {
  const titled = titleCase(raw);
  return CHANNEL_ALIASES[titled] || titled;
}

row.Region = cleanRegion(row.Region_Raw);               // " north " -> "North"; "E" -> "East"
row.Sales_Channel = cleanChannel(row.Sales_Channel_Raw); // "ONLINE" -> "Online"; "Reseller" -> "Partner"
```

Applied to the actual data:
- `Region_Raw` values seen: `" east "`, `" north "`, `E`, `EAST`, `East`, `N`, `NORTH`, `North`, `S`, `SOUTH`, `South`, `South `, `W`, `WEST`, `West`, `West ` → all normalize to `East`/`North`/`South`/`West`
- `Sales_Channel_Raw` values seen: `" direct "`, `" online "`, `" partner "`, `DIRECT`, `Direct`, `Direct Sales`, `E-commerce`, `ONLINE`, `Online`, `PARTNER`, `Partner`, `Reseller` → all normalize to `Direct`/`Online`/`Partner`

### Decision: dashboard derives its own `Region`/`Sales_Channel`, ignoring `Clean_Region`/`Clean_Channel`

The CSV ships precomputed `Clean_Region`/`Clean_Channel` columns, but per the literal
REQ-011/SCRUM-6 spec ("cleans Region_Raw and Sales_Channel_Raw"), the dashboard computes its
**own** `Region`/`Sales_Channel` from the raw columns rather than reading the precomputed ones —
the cleaning logic lives in `dashboard.html`, not in upstream data prep. The alias maps above
close the gap this would otherwise leave (abbreviations/synonyms not expanding under plain
trim+title-case), so the dashboard's independently-derived values match the CSV's own
`Clean_Region`/`Clean_Channel` 1:1 for this dataset. Any `Region_Raw`/`Sales_Channel_Raw` value
not covered by an alias falls back to plain trim+title-case.

---

## KPI calculations

All four are computed over rows where `Include_In_Analysis === "Yes"` **and** that pass the
current filter selection (Region / Category / Sales Channel).

| KPI | Formula |
|-----|---------|
| **Net Revenue** | `Σ Net_Revenue` over included, filtered rows |
| **Profit** | `Σ Profit` over included, filtered rows |
| **Orders** | `COUNT(DISTINCT Order_ID)` over included, filtered rows |
| **Return Rate** | `COUNT(Return_Flag === "Yes") / COUNT(rows) × 100`, over included, filtered rows — displayed to 1 decimal place |

If the filtered set is empty, all four cards show the AC-6 empty state instead of `0`/`NaN`.

---

## Chart types

All four charts use the same filtered, included row set as the KPI cards and re-render on every
filter change. Proposed library: **Chart.js** via CDN (per REQ-011 Dependencies — no build step).

| Chart | Type | X / series | Y / value |
|-------|------|-------------|-----------|
| Monthly revenue trend | Line | `Month_Start`, converted from Excel serial to a `MMM YYYY` label and **sorted by the underlying serial value** (not the label string) | `Σ Net_Revenue` per month |
| Regional target-attainment | Grouped bar (2 series: Actual, Target) | `Region` (cleaned) | Actual = `Σ Net_Revenue` per region; Target = see "Open item" below |
| Category revenue | Donut | `Product_Category` | `Σ Net_Revenue` per category |
| Return rate by channel | Bar | `Sales_Channel` (cleaned) | `COUNT(Return_Flag === "Yes") / COUNT(rows) × 100` per channel |

### Decision: target = region's own average monthly Net Revenue

`data/sales_data.csv` has no target/quota field. Approved approach: **Target(region) = that
region's own average monthly `Net_Revenue` across the full year**, computed independent of the
active filters, so it acts as a stable benchmark rather than shifting every time a filter
changes. The chart labels the second series "Target (avg. monthly)" so it reads as a computed
benchmark, not a claimed business quota. If a real `Region_Target` figure is supplied later
(e.g. a `Region_Target` column added to the CSV), this computed benchmark should be swapped for
it.

---

## Filter behavior

- Three dropdowns: Region, Product Category, Sales Channel — options are the distinct cleaned
  values present among included rows, plus an "All" default.
- Changing any dropdown re-filters the in-memory row set and recomputes all 4 KPIs + all 4
  charts in one pass (no re-fetch of the CSV).
- Empty-result combinations show an explicit empty state (AC-6) instead of blank/zeroed widgets.

## States & non-functional notes

- **Loading**: shown while `fetch()` + `Papa.parse()` are in flight.
- **Error**: shown if the CSV request fails or PapaParse reports parse errors (AC-7).
- **Empty (post-filter)**: shown when a filter combination yields zero included rows (AC-6).
- **Accessibility**: KPI values rendered as text (not canvas-only) so they're screen-reader
  readable; charts get `aria-label` summaries; dropdowns are native `<select>` elements for
  built-in keyboard support (NFR-A1–A3).
- **Security**: CSV values are inserted via `textContent`/Chart.js data options, never
  `innerHTML` string concatenation, since the CSV is treated as untrusted input.

---

## Confluence pairing

Paired Confluence page created under `teksystems-team-wwydvs1i.atlassian.net`, space
`~61d7097f326554006c190f2f` (Ashok Peddhirappa's personal space), nested under the new
`analyticservice — Design Documents Index` parent page: [\[analyticservice\] Sales Dashboard from
CSV Data](https://teksystems-team-wwydvs1i.atlassian.net/wiki/spaces/~61d7097f326554006c190f2f/pages/491534/analyticservice+Sales+Dashboard+from+CSV+Data).
It holds the architecture overview, ADR-style decision log, and scope — not a duplicate of the
technical detail in this file, per the GitHub/Confluence split in CLAUDE.md §10.

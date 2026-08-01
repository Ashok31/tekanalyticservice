# Design Doc: Sales Dashboard from CSV Data

| Field | Value |
|-------|-------|
| **Date** | 2026-08-01 |
| **Author** | Claude (on behalf of chakra.urs@gmail.com) |
| **Requirement** | [REQ-011](../requirements/REQ-011-sales-dashboard-csv.md) |
| **Jira** | [SCRUM-6](https://teksystems-team-wwydvs1i.atlassian.net/browse/SCRUM-6) |
| **Confluence** | — (blocked — see "Confluence pairing" note at the end of this doc) |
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

Per REQ-011 and the SCRUM-6 description, cleaning is: **trim whitespace, then title-case.**

```js
function cleanText(raw) {
  return raw
    .trim()
    .toLowerCase()
    .split(' ')
    .filter(Boolean)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

row.Region = cleanText(row.Region_Raw);          // " north " -> "North"
row.Sales_Channel = cleanText(row.Sales_Channel_Raw); // "ONLINE" -> "Online"
```

Applied to the actual data:
- `Region_Raw` values seen: `" east "`, `" north "`, `E`, `EAST`, `East`, `N`, `NORTH`, `North`, `S`, `SOUTH`, `South`, `South `, `W`, `WEST`, `West`, `West `
- `Sales_Channel_Raw` values seen: `" direct "`, `" online "`, `" partner "`, `DIRECT`, `Direct`, `Direct Sales`, `E-commerce`, `ONLINE`, `Online`, `PARTNER`, `Partner`, `Reseller`

### Decision: dashboard derives its own `Region`/`Sales_Channel`, ignoring `Clean_Region`/`Clean_Channel`

The CSV ships precomputed `Clean_Region` (`East`/`North`/`South`/`West`) and `Clean_Channel`
(`Direct`/`Online`/`Partner`) columns that already collapse abbreviations correctly. Per the
literal REQ-011/SCRUM-6 spec ("cleans Region_Raw and Sales_Channel_Raw — trim whitespace,
title-case"), the dashboard computes its **own** `Region`/`Sales_Channel` from the raw columns
instead of reading the precomputed ones, so the cleaning logic lives in `dashboard.html` and
isn't silently dependent on upstream data prep.

**Known gap this creates:** trim+title-case does not expand abbreviations or synonyms. `"E"`,
`"N"`, `"S"`, `"W"` stay as single letters (distinct dropdown entries from `"East"`, `"North"`,
etc.), and `"Reseller"` / `"E-commerce"` / `"Direct Sales"` stay as their own channel values
rather than collapsing into `Partner`/`Online`/`Direct`. This means the Region and Channel filter
dropdowns will show more distinct options than the 4 regions / 3 channels a stakeholder might
expect from `Clean_Region`/`Clean_Channel`. This is called out as an **open item** — flagging it
here rather than silently adding an abbreviation-expansion map that isn't in the approved spec.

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

### Open item: no target column exists

`data/sales_data.csv` has no target/quota field (flagged already in REQ-011's open questions).
This design proposes: **Target(region) = that region's own average monthly `Net_Revenue`
across the full year**, computed independent of the active filters, so it acts as a stable
benchmark rather than shifting every time the filter changes. The chart would label the second
series "Target (avg. monthly)" rather than implying a real business quota. **This is a stand-in,
not a business-approved target — needs explicit sign-off before implementation**, or a real
`Region_Target` column added to the CSV.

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

## Confluence pairing (blocker — needs your input)

CLAUDE.md requires every design doc to be paired with a Confluence page under
`srivenkatarama.atlassian.net` (space `65858`). This session's Atlassian access is actually to a
**different** site, `teksystems-team-wwydvs1i.atlassian.net` (where SCRUM-6 itself lives), and
that site currently has **zero Confluence spaces** provisioned — `getConfluenceSpaces` returned
an empty list. I can't create the paired page automatically as instructed. Let me know if you'd
like me to create a space/page on `teksystems-team-wwydvs1i.atlassian.net` instead, or if
Confluence access needs to be granted/reconfigured for this session first.

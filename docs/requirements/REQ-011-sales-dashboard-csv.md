# REQ-011: Sales dashboard from CSV data

| Field | Value |
|-------|-------|
| **ID** | REQ-011 |
| **Jira ticket** | [SCRUM-6](https://teksystems-team-wwydvs1i.atlassian.net/browse/SCRUM-6) |
| **Type** | UI |
| **Status** | Approved |
| **Author** | Claude (on behalf of chakra.urs@gmail.com) |
| **Date** | 2026-08-01 |
| **Figma** | — (no Figma spec provided; see Open questions) |
| **PR / Commit** | [PR #4](https://github.com/Ashok31/tekanalyticservice/pull/4) (adds test coverage; PR #3 merged the dashboard itself, PR #2 merged only the initial draft) |

## Description
Build a standalone, client-side sales dashboard (`dashboard.html`) that loads a static CSV
file (`data/sales_data.csv`) directly in the browser using PapaParse — no backend service or
API involved. The dashboard cleans raw region and sales-channel fields, computes KPIs, and
renders four charts, with dropdown filters to slice the data by Region, Category, and Channel.

## User stories
- As a **sales analyst**, I want to open a single HTML file and see revenue, profit, order
  count, and return rate at a glance so that I don't have to build a pivot table in Excel.
- As a **regional manager**, I want a chart showing target attainment by region so that I can
  quickly see which regions are over or under target.
- As a **category owner**, I want a revenue-by-category breakdown so that I can see which
  categories drive the most revenue.
- As an **operations lead**, I want to see return rate by sales channel so that I can spot
  channels with quality or fulfillment issues.
- As any of the above, I want to filter by Region, Category, and Channel so that I can drill
  into a specific slice of the business without editing the CSV.

## Scope
**In scope:**
- Single self-contained `dashboard.html` file (HTML/CSS/JS, no build step, no TypeScript)
- Load `data/sales_data.csv` client-side via PapaParse (CDN or vendored script)
- Data cleaning on load:
  - `Region_Raw` → trimmed, title-cased `Region`
  - `Sales_Channel_Raw` → trimmed, title-cased `Sales_Channel`
  - Rows with missing/unparseable required numeric fields are excluded from KPI/chart
    computation and counted in a visible "rows skipped" indicator
- KPI cards: Net Revenue, Profit, Orders, Return Rate
- Monthly revenue trend chart (line or bar, chronological by month)
- Regional target-attainment chart (actual vs. target by region)
- Category revenue donut chart
- Return-rate-by-channel chart
- Filter dropdowns: Region, Category, Sales Channel (multi-select or single-select, applied to
  all KPIs and charts simultaneously)
- Empty-state handling when a filter combination yields zero rows
- Loading state while the CSV is being fetched/parsed
- Error state if `data/sales_data.csv` is missing or fails to parse

**Out of scope:**
- Any backend/API — no `src/routes/` endpoint, no database read/write, no `analytics_events`
  table involvement
- Authentication/authorization (file is for internal/local use only)
- Writing back to the CSV or persisting filter state across sessions
- CSV upload UI (file path is fixed at `data/sales_data.csv` for this iteration)
- Editing or exporting the underlying data
- Real-time/auto-refresh of data

## Data flow
```
data/sales_data.csv (static file)
  ↓  fetch() + PapaParse.parse() (client-side, in-browser)
Raw rows: { ..., Region_Raw, Sales_Channel_Raw, ... }
  ↓  cleaning step (trim + title-case)
Cleaned rows: { ..., Region, Sales_Channel, ... }
  ↓  in-memory aggregation (JS, no server round-trip)
KPI totals (Net Revenue, Profit, Orders, Return Rate)
Chart datasets (monthly trend, region target-attainment, category donut, channel return rate)
  ↓
dashboard.html renders KPI cards + 4 charts
  ↓
Filter dropdowns (Region / Category / Channel) mutate the in-memory filtered dataset
  ↓  re-run aggregation
KPI cards + charts re-render
```

## Acceptance criteria
- [x] **AC-1**: Given `dashboard.html` is opened in a browser with `data/sales_data.csv`
      present, when the page loads, then PapaParse parses the CSV and the dashboard renders
      without requiring any backend service.
- [x] **AC-2**: Given raw rows contain `Region_Raw` / `Sales_Channel_Raw` values with extra
      whitespace or inconsistent casing (e.g. `" east coast "`, `"ONLINE"`), when the data is
      cleaned, then the dashboard displays and filters on trimmed, title-cased values
      (`"East Coast"`, `"Online"`).
- [x] **AC-3**: Given the cleaned dataset, when the dashboard renders, then the four KPI cards
      (Net Revenue, Profit, Orders, Return Rate) show values consistent with a manual
      calculation over the same rows.
- [x] **AC-4**: Given the cleaned dataset, when the dashboard renders, then a monthly revenue
      trend chart, a regional target-attainment chart, a category revenue donut, and a
      return-rate-by-channel chart are all displayed.
- [x] **AC-5**: Given the Region, Category, or Sales Channel dropdown is changed, when the
      selection is applied, then all four KPI cards and all four charts update to reflect only
      the filtered rows.
- [x] **AC-6**: Given a filter combination that matches zero rows, when applied, then the
      dashboard shows an explicit empty state instead of blank/broken charts or `NaN`/`0`
      values presented as real data.
- [x] **AC-7**: Given `data/sales_data.csv` is missing or fails to parse, when the page loads,
      then the dashboard shows a visible error message instead of a blank page or an
      unhandled JS exception.
- [x] **AC-8**: Given a row is missing a required numeric field (e.g. revenue or order count),
      when the dataset is processed, then that row is excluded from KPI/chart totals and the
      exclusion is reflected in a visible skipped-row indicator (not silently dropped without
      trace).

## NFR checklist
- [ ] **Perf** — LCP ≤ 2.5 s on a mid-tier device for a CSV of typical size (NFR-P3)
- [ ] **Security** — no secrets/credentials in the file; CSV is treated as untrusted input and
      values are inserted via safe DOM APIs (`textContent`/charting library APIs), never
      `innerHTML` string concatenation, to avoid script injection from CSV cell contents
- [ ] **Reliability** — parse errors and missing-file cases are caught and shown as an inline
      error state, not an unhandled exception (NFR-R2)
- [ ] **Accessibility** — WCAG 2.1 AA; charts have text alternatives / ARIA labels and KPI
      values are readable by screen readers (NFR-A1, NFR-A3)
- [ ] **Accessibility** — filter dropdowns and any interactive controls are fully keyboard
      navigable (NFR-A2)
- [ ] **Compatibility** — works on Chrome, Firefox, Safari latest 2 versions (NFR-C1)
- [ ] **Compatibility** — responsive at 320 px, 768 px, 1280 px breakpoints (NFR-C2)

_Standard API/DB NFRs (JWT auth, parameterised SQL, rate limiting, etc.) are not applicable —
this feature has no backend or database component._

## Dependencies
- `data/sales_data.csv` (729 rows, confirmed present on `main`) with columns: `Order_ID`,
  `Order_Date`, `Region_Raw`, `State`, `Sales_Channel_Raw`, `Product_Category`, `Product`,
  `Salesperson`, `Customer_Type`, `Units`, `Unit_Price`, `Discount_Pct`, `Unit_Cost`,
  `Return_Flag`, `Customer_Rating`, `Clean_Region`, `Clean_Channel`, `Gross_Sales`,
  `Net_Revenue`, `Total_Cost`, `Profit`, `Margin_Pct`, `Month_Start`, `Data_Quality_Flag`,
  `Include_In_Analysis`
- PapaParse library (CDN script tag or vendored copy — no npm/build step since this is a
  static HTML file)
- A charting library for the 4 charts (e.g. Chart.js via CDN) — to be confirmed in the design
  doc

## Open questions
- [ ] No Figma spec has been provided for this UI. Per CLAUDE.md §8.2/§11, a Figma spec is
      normally required before writing UI code — confirm whether to proceed from this written
      spec alone or provide a Figma link first.
- [ ] Should filters be single-select or multi-select dropdowns?
- [ ] Should Net Revenue/Profit be currency-formatted, and if so, in what locale/currency?
- [ ] Is `dashboard.html` served as a static file from an existing route, or opened directly
      from disk?

## Decision log
| Date | Decision | Reason |
|------|----------|--------|
| 2026-08-01 | Client-side only, no backend/API | SCRUM-6 scope is CSV-in-browser via PapaParse, not a service-backed dashboard |
| 2026-08-01 | Target(region) = region's own average monthly Net_Revenue across the year, labeled "Target (avg. monthly)" | No target/quota column exists in the CSV; approved as a computed stand-in benchmark (see design doc) |
| 2026-08-01 | Dashboard derives its own `Region`/`Sales_Channel` from `_Raw` columns (trim+title-case plus an alias map for abbreviations/synonyms), rather than reading `Clean_Region`/`Clean_Channel` | Keeps cleaning logic in `dashboard.html` per the literal spec, while the alias map closes the abbreviation gap so results still match `Clean_Region`/`Clean_Channel` 1:1 (freehand per stakeholder direction; see design doc) |
| 2026-08-01 | Row inclusion keys off `Include_In_Analysis == "Yes"` | CSV already rolls up all data-quality issues (duplicates, missing fields, etc.) into this single flag |
| 2026-08-01 | Extracted cleaning/KPI/chart logic into `reports/dashboard-logic.js` and added `reports/__tests__/dashboard-logic.test.js` (26 Jest tests, all passing) | `dashboard.html`'s inline `<script>` wasn't unit-testable; extraction lets Jest cover it directly per CLAUDE.md's testing requirement |
| 2026-08-01 | Fixed a bug the new tests caught: a blank `Net_Revenue`/`Profit`/`Month_Start` string coerced to `Number('') === 0` and passed the "required field" check, so blank rows were silently counted as revenue 0 instead of being excluded per AC-8 | `processRows` now checks the raw string is non-empty before coercing to a number |

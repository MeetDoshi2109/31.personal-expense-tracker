# Spendly — Software Requirements Specification

**Product:** Spendly — Personal Expense Tracking Mobile Application
**Document type:** Software Requirements Specification (SRS)
**Version:** 2.1
**Status:** Implemented (Phases 1 & 2 shipped)
**Last updated:** 2027-01-01
**Companion document:** [`docs/PRD.md`](./PRD.md) — product rationale and all diagrams

---

## 1. Purpose

This document is the normative list of requirements for Spendly. Every requirement carries
a stable ID (`FR-xx` for functional, `DR-xx` for data, `NFR-xx` for non-functional) that is
cited directly in the source code so code and specification can never drift:

| ID cited in source | Meaning | Reference |
| --- | --- | --- |
| `FR-01` | INR (rupee) is the product default currency | [store.js](../assets/js/store.js#L20) |
| `FR-14` | Global search across every month, not just the visible one | [store.js](../assets/js/store.js#L874), [app.js](../assets/js/app.js#L40) |
| `FR-25` | First-run walkthrough that introduces the six tabs | [app.js](../assets/js/app.js#L1075) |
| `FR-26` | Month navigation on every month-scoped screen | [app.js](../assets/js/app.js#L92) |
| `FR-27` | Designed empty states and text-only error reporting | [app.js](../assets/js/app.js#L167) |
| `DR-01..DR-09` | The database requirements in §4 of this file | [store.js](../assets/js/store.js#L9) |
| `DR-02` | Boot hydrates the app from the IndexedDB snapshot | [app.js](../assets/js/app.js#L2051) |

## 2. Audience

- **Implementers** — the requirement IDs are the contract the code satisfies.
- **Reviewers / QA** — §8 is the traceability matrix; §7 lists how each requirement is verified.
- **Designers** — §5 constraints (accessibility, motion, contrast) are non-negotiable.

## 3. Scope and definitions

| Term | Definition |
| --- | --- |
| Transaction | One income or expense row: amount, category, date, note, payment method. |
| Budget | A monthly spending ceiling — either the global monthly budget or a per-category limit. |
| Goal | A savings target with an amount already saved and an optional deadline. |
| Recurring rule | A template (amount + category + frequency) that auto-posts transactions when due. |
| Mirror | The synchronous `localStorage` copy of state at key `spendly.data.v1`. |
| Snapshot | The full set of rows read from / written to IndexedDB in one transaction. |
| Engine | Which persistence backend is live: `IndexedDB` or `localStorage`. |

**In scope (v2):** capture, edit, delete, month navigation, sorting and filtering,
budgets (overall and per category), charts, savings goals, recurring rules, search,
CSV/JSON export, sample-data loading, settings, the first-run walkthrough, and
local-first persistence.
**Out of scope:** multi-user accounts, server sync, receipt OCR, bank feeds, multi-currency
ledgers (one currency per account; switching re-labels, it does not convert).

### 3.1 Actors

| Actor | Description | Primary tabs |
| --- | --- | --- |
| **Everyday tracker** | Salaried India-based user logging daily UPI/card spend. | Home, Activity |
| **Budget planner** | Sets monthly and category ceilings, watches progress bars. | Budgets, Reports |
| **Goal setter** | Sets aside money for a target (trip, phone, emergency fund). | Plan |
| **Bill payer** | Wants rent, broadband and OTT charges posted automatically. | Plan |
| **Data owner** | Exports/imports data, resets the account, inspects the storage engine. | Settings |

---

## 4. Functional requirements

Priorities use **M** = Must, **S** = Should, **C** = Could (MoSCoW).

### 4.1 Money and currency

| ID | Priority | Requirement | Acceptance criteria |
| --- | --- | --- | --- |
| **FR-01** | M | The default currency is the Indian Rupee (`INR`, symbol `₹`, locale `en-IN`). | A fresh install seeds `settings.currency === 'INR'`; `Store.currency().code === 'INR'`; INR leads the currency list. |
| **FR-02** | S | The user may switch the display currency between INR, USD, EUR, GBP, AED, SGD, AUD, JPY and CNY. | Changing the currency in Settings re-formats every amount immediately; the choice persists. JPY renders with zero decimals. |
| **FR-13** | S | Every transaction records a payment method: UPI, Card, Cash, Net banking or Mobile wallet. UPI is the default. | The add-expense sheet pre-selects UPI; the saved row shows the method label; the CSV export carries the label. |

**Money formatting rules (binding on FR-01/FR-02):**

- Amounts use the locale's own grouping — `en-IN` gives lakh grouping: `₹1,23,457`.
- Below ₹1,000 paise are shown (`₹999.50`); at ₹1,000 and above they are dropped for scannability.
- Compact figures (stat cards, chart axes, quick-add chips) use **lakh / crore** and always
  carry the symbol, so `₹2.5 L` and `₹2.5 Cr` can never be misread as bare numbers.

### 4.2 Capture, browse and manage

| ID | Priority | Requirement | Acceptance criteria |
| --- | --- | --- | --- |
| **FR-04** | M | Add an expense or an income from anywhere via the floating action button. | The FAB opens the sheet; switching type rebuilds the form in place without losing typed input. |
| **FR-05** | M | Edit any existing transaction. | Tapping a row opens the sheet pre-filled; saving updates the row in place. |
| **FR-06** | M | Delete a transaction, with a confirmation step and an undo window. | Deletion asks for confirmation; the toast offers **Undo**, which restores the exact row. |
| **FR-07** | M | Ship a usable default category set: 11 expense and 4 income categories, each with icon and colour. | `Store.categories()` returns 15 rows; the category grid and the category picker agree. |
| **FR-10** | S | Group the transaction list by day with a per-day subtotal, above a result count and the running total of what is shown. | Each day header shows the day label and the day's net amount; the summary row reads "N of M transactions" and "Total ₹X" for the filtered set. |
| **FR-26** | S | Navigate months from every month-scoped screen (Home, Activity, Budgets, Reports). | Each carries a month stepper with labelled previous/next buttons; the app opens on the current month and the label reads "This month" there; stepping moves exactly one month and repaints the screen and its charts. |
| **FR-27** | S | Every list surface has a designed empty state, and every form reports failures in text. | Home, Activity, Budgets, Plan (goals and rules) and Reports each render a titled empty state with an explanatory line and, where useful, a call to action; a failed save shows an error summary with focus moved to it and per-field messages, never colour alone. |

### 4.3 Budgets and alerts

| ID | Priority | Requirement | Acceptance criteria |
| --- | --- | --- | --- |
| **FR-03** | M | Show a home dashboard: amount spent this month, the monthly budget, what remains, the change versus last month, a 30-day spending line, a category donut, a savings-goal strip and the five most recent rows. | The hero card renders spent / income / net / transaction count plus a signed delta pill; the budget card shows a progress bar with an "Over by" or "left" line; four stat tiles (daily average, days left, top category, budgets on track) sit below it; both charts carry a data-table fallback; a goal strip appears only when at least one goal exists. |
| **FR-08** | M | Set the **overall monthly budget** and a monthly limit **per category**, seeded with sensible rupee defaults. | `settings.monthlyBudget` drives the Home hero and the Budgets "Overall monthly budget" card, both editable via the same sheet; `Store.budgets()` returns the seeded per-category limits; categories without a limit are offered as one-tap chips under **Add a budget**; setting a limit persists and drives the progress bar. |
| **FR-09** | M | Warn when a category or the overall budget approaches or exceeds its limit with a non-colour-only signal. | Progress bars and badges switch to a warning and then an over-budget state, each carrying text or an icon, not hue alone; Home additionally raises an alert banner — "Approaching your budget" at ≥ 80%, "Monthly budget exceeded" when over, the latter with a **Review** action into Budgets. |

### 4.4 Search and reports

| ID | Priority | Requirement | Acceptance criteria |
| --- | --- | --- | --- |
| **FR-11** | M | Search the visible month by text, and filter it by category and type; sort the result either way. | Typing filters the list after a 180 ms debounce; filters compose with the query; the category and sort selects offer **Newest first / Oldest first / Highest amount / Lowest amount**; the result count is announced through a polite live region. |
| **FR-14** | M | **Global search** — flip the Activity search between the visible month and **all months on record**. | The scope switch has `role="switch"`; all-months results are a superset of month results and are labelled "(all months)"; the month stepper is hidden while the all-months scope is on. |
| **FR-12** | S | Reports: six-month income-versus-expense bars, a category breakdown, four insight tiles, the largest single expense of the month, and the top merchants and notes. | The insight tiles read savings rate (income kept), daily average, six-month spend and change versus last month; the largest-expense card names the row, its date and its category; "Top merchants and notes" lists the five biggest notes with a count; every chart renders as `svg[role="img"]` and exposes a `.dtable` alternative. |

### 4.5 Planning — goals and recurring bills

| ID | Priority | Requirement | Acceptance criteria |
| --- | --- | --- | --- |
| **FR-15** | S | Create, edit and delete a savings goal with name, target, optional deadline, icon and colour. | Goal cards show target, saved, remaining and a progress bar, pluralised correctly; a reached goal carries a **Reached** marker; the Plan header summarises goal count, total set aside against total target, recurring outflow per month and how many rules are due. |
| **FR-16** | S | Contribute to a goal, including one-tap quick amounts (₹500 / ₹1,000 / ₹2,500 / ₹5,000). | A quick chip fills the field; saving grows `saved` by exactly that amount and never below zero. |
| **FR-17** | S | Create, edit and delete a recurring rule: type, amount, category, note, weekly or monthly frequency. | The rule is listed with its next due date and a monthly in/out header; the frequency choice is preserved on save; an overdue active rule shows its next date in the negative colour with the relative day. |
| **FR-18** | S | Auto-post every due occurrence, then advance each rule to its next date — and allow the same run to be triggered by hand. | Posting is idempotent and runs on every boot; the Plan tab offers **Post N due** when rules are ready; monthly rules landing on the 31st clamp to the 28th/30th/29th rather than skipping; a runaway rule is bounded to 60 posts per run; auto-posted rows are marked as such. |
| **FR-19** | S | Pause and resume a rule without deleting it. | The row carries `role="switch"` with `aria-checked`; pausing stops posting and shows a "paused" label instead of a next date; resuming restarts it. |

### 4.6 Portability, settings, accessibility and onboarding

| ID | Priority | Requirement | Acceptance criteria |
| --- | --- | --- | --- |
| **FR-20** | S | Export all transactions as CSV. | Header `Date,Type,Category,Note,Method,Amount,Currency`; amounts are plain decimals (no symbol) so spreadsheets parse them; values are quoted when needed. |
| **FR-21** | S | Export and re-import a full JSON backup. | The exported document reloads through `importJson()` to an equivalent state. |
| **FR-22** | M | Settings carries Profile (display name), Money (display currency and the overall monthly budget), Appearance (dark/light theme), Your data (export, import, sample data, clear), Introduction (FR-25), the storage-engine card (FR-23) and a design note. | Theme applies before first paint; **Clear all data** asks for confirmation and warns to back up first; **Load sample data** confirms, then replaces everything with the demo dataset and returns to Home; the name field is optional and caps at 24 characters. |
| **FR-23** | C | Surface the live storage engine and database schema in Settings. | The card names the engine (`IndexedDB`/`localStorage`), the database name, the version and the object stores; a button forces a durable write. |
| **FR-24** | M | Accessibility: no information conveyed by colour alone; keyboard-complete; charts have text equivalents. | 44×44 px touch targets; focus moves to a focusable error summary on validation failure; every chart is paired with a toggleable data table. |
| **FR-25** | M | **First-run walkthrough** — a modal overlay that opens once on a fresh install and introduces each of the six tabs in turn, replayable from Settings. | Opens only when `settings.tourSeen` is false, deferred until after `Store.hydrate()`; one step per tab, generated from `TABS` so it can never describe a tab that does not exist; Skip on every step, Escape to dismiss, ←/→ to move, Tab trapped inside the dialog, focus on the step heading; closing persists `tourSeen: true` through `Store.updateSettings()`; the Settings card offers **Replay the walkthrough**. |

---

## 5. Non-functional requirements

| ID | Category | Requirement |
| --- | --- | --- |
| **NFR-01** | Accessibility | WCAG 2.1 AA: ≥ 4.5:1 text contrast in both themes, visible focus, logical tab order, `role="switch"`/`aria-checked` on switches, `aria-pressed` on chips, skip link to `#screen`. |
| **NFR-02** | Accessibility | Every chart (`.chart`) must ship a data-table fallback (`.dtable`) toggled by `[data-chart-table]`; charts are `role="img"` with an accessible name. |
| **NFR-03** | Accessibility | Hit areas ≥ 44×44 px even where the visual control is smaller (the recurring-rule switch is a 44×44 button around a 40×24 track). |
| **NFR-04** | Motion | Respect `prefers-reduced-motion`: all transitions collapse to zero duration. |
| **NFR-05** | Contrast | Respect `prefers-contrast`: borders and muted text strengthen. |
| **NFR-06** | Performance | No build step and no framework. First paint is synchronous from the mirror; durable writes are debounced (250 ms) and off the interaction path. |
| **NFR-07** | Portability | Runs from static hosting or a local `file://` path; degrade to `localStorage` when IndexedDB is blocked, without data loss of the session. |
| **NFR-08** | Privacy | Data never leaves the device — no network calls other than loading the typeface and the structural stylesheet. |
| **NFR-09** | Integrity | Snapshot writes are atomic (one transaction) and all inbound data passes through `normalize()` validation and clamping. |
| **NFR-10** | Responsiveness | Mobile-first single column, shell capped at `--app-max: 480px`, bottom tab bar of 64 px with safe-area padding. |
| **NFR-11** | Localisation | All money formatting is driven by `Intl` via the currency's locale; no hard-coded separators. |

---

## 6. Data requirements (DR-01 … DR-09)

These nine requirements are cited verbatim by the data layer
([store.js](../assets/js/store.js#L9)) and are detailed with diagrams in
[`docs/PRD.md` § Data architecture](./PRD.md#data-architecture).

| ID | Requirement | Rationale |
| --- | --- | --- |
| **DR-01** | **IndexedDB is the system of record.** Database name `spendly`, version `1`, implemented in `assets/js/db.js`. | A structured, indexed, transactional store that survives cache clearing better than a single JSON blob and can be queried by index. |
| **DR-02** | **Boot hydrates from the database.** On start the app reads the snapshot; if it has data the snapshot replaces the in-memory state and the UI repaints once; if it is empty the seeded state is migrated into the database. | The authoritative copy must win over a stale mirror. |
| **DR-03** | **Six object stores** with declared key paths: `transactions(id)`, `categories(id)`, `budgets(categoryId)`, `goals(id)`, `recurring(id)`, `meta(key)`. | One store per entity keeps keys and indexes honest. |
| **DR-04** | **Secondary indexes for the queries the app actually runs:** `transactions.month`, `transactions.date`, `transactions.categoryId`, `transactions.type`, `goals.createdAt`, `recurring.nextDate`. | Month roll-ups, category drill-downs and due-rule scans get index access rather than full scans. |
| **DR-05** | **Atomic snapshot writes.** Every store is cleared and re-populated inside a single `readwrite` transaction; `transaction.oncomplete` is the only success signal. | No half-saved state, and the dataset (hundreds of rows) makes full mirroring simpler and safer than diffing. |
| **DR-06** | **A synchronous `localStorage` mirror at key `spendly.data.v1` is maintained in parallel.** | The pre-paint theme script in `index.html` must read synchronously, and the app must keep working where IndexedDB is unavailable. |
| **DR-07** | **Durable writes are debounced (250 ms) and forceable.** `save()` writes the mirror immediately and schedules the database write; `flush()` performs it now. | Keeps rapid edits cheap while guaranteeing a way to commit before export or exit. |
| **DR-08** | **Graceful degradation.** Where IndexedDB is missing or blocked (private mode, some `file://` origins, jsdom), the app runs on the mirror; `Store.mode()` reports the live engine and Settings surfaces it. | The product never becomes unusable because of a storage policy. |
| **DR-09** | **Schema versioning and upgrade paths.** Stores and indexes are created in `onupgradeneeded` against `DB_VERSION`; `meta` holds `settings`, `schemaVersion` and `updatedAt`; a newer tab triggers `onversionchange`, which closes the stale connection and clears the cached open promise. | Forward-only schema evolution with no wedged tabs. |

**Schema summary (as created by `db.js`):**

| Object store | Key path | Indexes | Holds |
| --- | --- | --- | --- |
| `transactions` | `id` | `month`, `date`, `categoryId`, `type` | Every income/expense row, including auto-posted ones (`auto: true`, `ruleId`). |
| `categories` | `id` | — | The 11 expense + 4 income categories. |
| `budgets` | `categoryId` | — | One row per category limit: `{ categoryId, amount }`. |
| `goals` | `id` | `createdAt` | Savings goals. |
| `recurring` | `id` | `nextDate` | Recurring rule templates and their next due date. |
| `meta` | `key` | — | `settings`, `schemaVersion`, `updatedAt`. |

**Integrity rules enforced on write and on load (`normalize()`):**

- Transactions require a numeric `amount`, a `date` and a `categoryId`; a `month` key is
  derived from the date on write.
- Budget amounts and goal targets/savings are absolute and rounded to 2 decimals; a goal's
  `saved` is clamped at ≥ 0.
- Recurring rules require `id`, `amount`, `categoryId` and `nextDate`.

---

## 7. Verification

Every requirement above was verified by one of four harnesses; all pass.

| Layer | Harness | What it proves |
| --- | --- | --- |
| Syntax | `node --check` on all five scripts | No parse errors in the shipped bundle. |
| Logic | `vm` sandbox smoke test (~70 assertions) | FR-01/FR-02/FR-13 money and currency rules, FR-07 category set, FR-14 superset property, FR-15–FR-19 goal and recurring behaviour, FR-18 date clamping, FR-20 CSV shape, FR-23 `schema()`, and empty-state resilience. |
| Integration | `jsdom` end-to-end over `index.html` + all five scripts | FR-04–FR-06 capture flow, FR-03/FR-08/FR-09 dashboard and budgets, FR-10/FR-26 list grouping and month stepping, FR-11/FR-14 search, filters, sorting and the all-months switch, FR-12 reports, FR-15–FR-19 Plan tab, FR-20–FR-23 export/settings/storage card, FR-22 reset and sample data, FR-27 empty states — with zero uncaught errors. |
| Behaviour | `tour-check.js` jsdom harness (96 assertions) | FR-25 first-run walkthrough: 7-step order, the six tab shortcuts and their copy, dot count, Skip / Back / Next / `Start tracking`, ←/→ with no wrap, Escape, the Tab trap, focus landing on the step heading, `tourSeen` round-tripping through the store (a seen user is not re-walked), and the Settings replay. |

Run order: `node --check assets/js/*.js` → smoke harness → jsdom harness → `tour-check.js`.

---

## 8. Traceability matrix

Every requirement group maps to a screen and to the module that satisfies it.

![Diagram — 8. Traceability matrix](images/srs-01-traceability.png)

<details>
<summary>Mermaid source</summary>

```mermaid
flowchart LR
    subgraph Req["Requirement groups"]
        R1["FR-01 · FR-02 · FR-13<br/>Money and currency"]
        R2["FR-04 · FR-05 · FR-06 · FR-07<br/>FR-10 · FR-26 · FR-27<br/>Capture, browse and manage"]
        R3["FR-03 · FR-08 · FR-09<br/>Budgets and alerts"]
        R4["FR-11 · FR-12 · FR-14<br/>Search and reports"]
        R5["FR-15 · FR-16 · FR-17 · FR-18 · FR-19<br/>Planning"]
        R6["FR-20 · FR-21 · FR-22 · FR-23<br/>Portability and settings"]
        R7["FR-24<br/>Accessibility"]
        R9["FR-25<br/>Onboarding"]
        R8["DR-01 to DR-09<br/>Data layer"]
    end

    subgraph Code["Implementation"]
        C1["store.js<br/>currency · money · methodLabel"]
        C2["app.js<br/>sheets · list · monthStepper<br/>emptyState · toasts"]
        C3["app.js<br/>renderBudgets · budgetStatus"]
        C4["app.js · charts.js<br/>search · searchAll · charts"]
        C5["app.js · store.js<br/>goals · recurring engine"]
        C6["store.js<br/>exportCsv · exportJson · schema"]
        C7["theme.css<br/>focus · contrast · motion"]
        C9["app.js · theme.css<br/>tour module · #tour-root"]
        C8["db.js<br/>IndexedDB gateway"]
    end

    subgraph Proof["Verified by"]
        V1["vm smoke harness<br/>~70 assertions"]
        V2["jsdom end-to-end<br/>on index.html"]
        V3["node --check<br/>syntax gate"]
    end

    R1 --> C1
    R2 --> C2
    R3 --> C3
    R4 --> C4
    R5 --> C5
    R6 --> C6
    R7 --> C7
    R9 --> C9
    R8 --> C8

    C1 --> V1
    C5 --> V1
    C6 --> V1
    C8 --> V1
    C2 --> V2
    C3 --> V2
    C4 --> V2
    C7 --> V2
    C9 --> V2
    C1 --> V3
    C2 --> V3
    C8 --> V3
```

</details>

| Requirement | PRD section | Primary source |
| --- | --- | --- |
| FR-01 | Money & currency rules | [store.js](../assets/js/store.js#L20) |
| FR-02 | Settings | [store.js](../assets/js/store.js#L410) |
| FR-03 | Home / Overview | [app.js](../assets/js/app.js#L238) |
| FR-04 – FR-06 | Capture flow | [app.js](../assets/js/app.js#L1119) |
| FR-07 | Category model | [store.js](../assets/js/store.js#L42) |
| FR-08 – FR-09 | Budgets | [app.js](../assets/js/app.js#L468) |
| FR-10 – FR-11 | Activity | [app.js](../assets/js/app.js#L385) |
| FR-12 | Reports | [app.js](../assets/js/app.js#L545) |
| FR-13 | Payment methods | [store.js](../assets/js/store.js#L33) |
| FR-14 | Global search | [store.js](../assets/js/store.js#L874) |
| FR-15 – FR-16 | Goals | [store.js](../assets/js/store.js#L516) |
| FR-17 – FR-19 | Recurring engine | [store.js](../assets/js/store.js#L604) |
| FR-20 | CSV export | [store.js](../assets/js/store.js#L990) |
| FR-21 | Backup / restore | [store.js](../assets/js/store.js#L1080) |
| FR-22 | Settings | [app.js](../assets/js/app.js#L752) |
| FR-23 | Storage engine card | [store.js](../assets/js/store.js#L381) |
| FR-24 | Accessibility | [theme.css](../assets/css/theme.css) |
| FR-25 | First-run walkthrough | [app.js](../assets/js/app.js#L1075) |
| FR-26 | Month navigation | [app.js](../assets/js/app.js#L92) |
| FR-27 | Empty and error states | [app.js](../assets/js/app.js#L167) |
| DR-01 – DR-09 | Data architecture | [db.js](../assets/js/db.js) |
| NFR-01 – NFR-11 | Non-functional | [theme.css](../assets/css/theme.css), [store.js](../assets/js/store.js) |

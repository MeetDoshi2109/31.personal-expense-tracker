# Spendly — Personal Expense Tracking Mobile Application

Spendly is a **mobile-first, local-first expense tracker** that opens straight onto a rupee
dashboard, makes logging a spend a two-tap job, and turns that data into budgets, charts,
savings goals and auto-posted recurring bills.

There is **no account, no server and no build step** — the whole app is static HTML, CSS and
vanilla JavaScript, and no data ever leaves the device.

![Spendly hero — rupee monthly summary, budget progress, category donut and six-month trend](docs/images/readme-hero.svg)

![Spendly navigation map](docs/images/prd-02-navigation-map.png)

---

## Features

**Money**
- **INR (₹) is the default currency**, formatted with `en-IN` lakh grouping (`₹1,23,457`) and
  lakh/crore shorthand for compact figures.
- Switch the display currency between INR, USD, EUR, GBP, AED, SGD, AUD, JPY and CNY.
- Every transaction records a payment method — **UPI** (default), Card, Cash, Net banking or
  Mobile wallet.

**Capture, browse and manage**
- Add an expense or income from the floating action button on any screen; edit any row in place.
- Delete with a confirmation step and an **Undo** window.
- 11 expense + 4 income categories ship by default, each with its own icon and colour.
- Day-grouped list with per-day subtotals, a result count and a running total.
- **Month navigation** on every month-scoped screen (Home, Activity, Budgets, Reports).
- Designed empty states and text-based error reporting on every surface.
- **Global search** — flip the Activity search between the visible month and **all months on
  record** — plus type / category filters and four sort orders.

**Budgets and alerts**
- An **overall monthly budget** plus a limit **per category**, seeded with sensible rupee defaults.
- Progress bars and badges that switch to a warning and then an over-budget state, always with
  text or an icon — never colour alone.
- A Home alert banner at 80% ("Approaching your budget") and when exceeded
  ("Monthly budget exceeded", with a **Review** action).

**Reports**
- Six-month income-versus-expense bars and a category breakdown.
- Four insight tiles: savings rate, daily average, six-month spend and change versus last month.
- Largest single expense of the month, plus top merchants and notes.
- A 30-day spending line and a category donut on Home.

**Planning**
- Savings goals with target, optional deadline, icon, colour and one-tap contributions
  (₹500 / ₹1,000 / ₹2,500 / ₹5,000).
- Recurring rules (weekly or monthly) that auto-post rent, bills and salary when due —
  idempotent, clamped for short months, and manually triggerable via **Post N due**.
- Pause and resume a rule without deleting it.

**Portability and settings**
- Export transactions to **CSV** and back up / restore a full **JSON** document.
- Load a demo dataset or clear everything, and force a durable write.
- Surface the live storage engine and database schema in Settings.
- An **Introduction** card that replays the first-run walkthrough (FR-25).

---

## Tech stack

| Layer | Choice |
| --- | --- |
| Markup | Hand-written HTML5, one screen shell with delegated events |
| Styling | CSS custom properties + utility classes (no framework, no build) |
| Logic | ES5-style vanilla JavaScript in IIFEs, loaded with `defer` |
| Charts | Hand-rolled inline SVG (`assets/js/charts.js`) |
| Persistence | **IndexedDB** (system of record) mirrored to **`localStorage`** |
| Typeface | IBM Plex Sans (Google Fonts) |

No package manager, bundler or transpiler is required to run the app.

---

## Project structure

```
31.personal expense tracker/
├── index.html                     # App shell: skip link, aurora backdrop, tab bar, FAB, roots
├── README.md                      # This file
├── assets/
│   ├── css/
│   │   └── theme.css              # Design tokens, glassmorphism surfaces, dark + light themes
│   └── js/
│       ├── db.js                  # IndexedDB gateway (DB "spendly", v1, 6 object stores)
│       ├── store.js               # State, money rules, budgets, goals, recurring engine, export
│       ├── charts.js              # Inline-SVG charts + data-table fallbacks
│       ├── icons.js               # Single-family SVG icon set
│       └── app.js                 # Shell, screens, sheets, walkthrough, interactions
├── design-system/
│   └── spendly/
│       ├── MASTER.md              # Generated master design file (tokens, colour, spacing)
│       └── pages/app-shell.md     # Page-level overrides (e.g. IBM Plex Sans)
└── docs/
    ├── REQUIREMENTS.md            # Software Requirements Specification (FR / DR / NFR)
    ├── PRD.md                     # Product Requirements Document with all diagrams
    ├── Spendly-Requirements-SRS.pdf
    ├── Spendly-PRD.pdf
    └── images/                    # 26 PRD + 1 SRS diagrams (PNG) and 3 README banners (SVG)
```

**Script load order matters.** `index.html` loads them `defer` in this order:
`db.js → store.js → charts.js → icons.js → app.js` — `Store` hydrates from IndexedDB on boot.

---

## Getting started

The app is a static bundle; there is nothing to install or compile.

**Option A — open the file**

Open [`index.html`](./index.html) directly in a modern browser. This works via `file://`;
where IndexedDB is blocked the app automatically falls back to the `localStorage` mirror.

**Option B — serve it locally (recommended)**

A local origin gives IndexedDB a stable home. From the project root:

```bash
python -m http.server 8080
```

Then visit <http://localhost:8080>. Any static server works (`npx serve`, VS Code Live Server, …).

**First run.** A fresh install seeds a demonstrable rupee dataset, then shows the
**first-run walkthrough** — a modal that introduces each of the six tabs in turn. Dismiss it
with *Skip* or *Start tracking*; you can replay it any time from **Settings → Introduction**.

---

## Screens

Six tabs, one screen each, with modal sheets for every mutation.

![Spendly's six tabs cycling into view](docs/images/readme-tabs.svg)

| Tab | What it shows |
| --- | --- |
| **Home** | Month stepper, budget alert banner, hero (spent / income / net / delta), monthly-budget card, four stat tiles, 30-day trend line, category donut, goal strip, five recent rows |
| **Activity** | Month stepper, search field, all-months scope switch, type / category / sort filters, day-grouped list with subtotals, count and running total |
| **Budgets** | Overall monthly budget card, category progress rows with warning and over states, "Add a budget" chips |
| **Plan** | Summary tiles (goals, set aside, recurring out, due now), goal cards with progress, recurring rules with pause switches and a **Post due** action |
| **Reports** | Six-month bars, category breakdown, four insight tiles, largest single expense, top merchants and notes |
| **Settings** | Profile, currency, overall monthly budget, theme, export / import / sample / clear, walkthrough replay, storage engine card |

---

## Data and storage

Spendly keeps **one copy of the truth and one fast mirror**:

![Spendly dual-persistence — localStorage writes instantly, IndexedDB writes debounced](docs/images/readme-persistence.svg)

| Layer | Detail |
| --- | --- |
| **System of record** | IndexedDB database `spendly`, version `1`, created in `assets/js/db.js` |
| **Object stores** | `transactions(id)`, `categories(id)`, `budgets(categoryId)`, `goals(id)`, `recurring(id)`, `meta(key)` |
| **Indexes** | `transactions.month/date/categoryId/type`, `goals.createdAt`, `recurring.nextDate` |
| **Mirror** | Synchronous `localStorage` copy at key `spendly.data.v1` (drives the pre-paint theme script) |
| **Writes** | Mirror written immediately; IndexedDB write debounced 250 ms and forceable |
| **Degradation** | Where IndexedDB is missing or blocked, the app runs on the mirror and Settings reports `localStorage` as the live engine |

Boot reads the IndexedDB snapshot; if it holds data, that snapshot wins over a stale mirror and
the UI repaints once. Exports round-trip through the same validation used on load.

---

## Design system

The interface is **glassmorphism** built from the generated master file
[`design-system/spendly/MASTER.md`](./design-system/spendly/MASTER.md):

- Trust-blue `#1E40AF` and profit-green `#059669` on a dark `#0F172A` base, with a full light theme.
- Three token layers — primitive → semantic → component — expressed as CSS custom properties in
  [`assets/css/theme.css`](./assets/css/theme.css).
- Typography overridden to **IBM Plex Sans** (see
  [`design-system/spendly/pages/app-shell.md`](./design-system/spendly/pages/app-shell.md)).
- Mobile-first single column, shell capped at `--app-max: 480px`, 64 px bottom tab bar with
  safe-area padding.

---

## Accessibility

- WCAG 2.1 AA contrast in both themes, visible focus and a logical tab order.
- ≥ 44×44 px hit areas even where the visual control is smaller.
- No information conveyed by colour alone — every state carries text or an icon.
- Every chart is `role="img"` with an accessible name and a **toggleable data-table fallback**.
- Focus moves to a focusable error summary on validation failure; the walkthrough traps Tab
  and is fully keyboard-drivable.
- Respects `prefers-reduced-motion` and `prefers-contrast`.

---

## Documentation

| Document | What it is |
| --- | --- |
| [`docs/REQUIREMENTS.md`](./docs/REQUIREMENTS.md) | The normative SRS: **FR-01 … FR-27**, **DR-01 … DR-09**, **NFR-01 … NFR-11**, with acceptance criteria and a traceability matrix |
| [`docs/PRD.md`](./docs/PRD.md) | The product rationale, personas, information architecture, **26 diagrams**, risks and open questions |
| [`docs/Spendly-Requirements-SRS.pdf`](./docs/Spendly-Requirements-SRS.pdf) | The SRS as a print-ready PDF |
| [`docs/Spendly-PRD.pdf`](./docs/Spendly-PRD.pdf) | The PRD as a print-ready PDF, diagrams embedded |

Requirement IDs are **cited directly in the source code** (e.g. `FR-25` in
[`app.js`](./assets/js/app.js), `DR-01..DR-09` in [`store.js`](./assets/js/store.js)), so the
specification and the implementation cannot drift apart.

---

## Verification

The shipped bundle passes four gates: a `node --check` syntax pass on all five scripts, a `vm`
sandbox smoke test of the money/budget/goal/recurring logic, a `jsdom` end-to-end run of
`index.html` covering every screen, and a 96-assertion harness for the first-run walkthrough.
See [`docs/REQUIREMENTS.md` § 7](./docs/REQUIREMENTS.md) for what each layer proves.

---

## Scope

**In scope:** capture, edit, delete, month navigation, sorting and filtering, budgets (overall
and per category), charts, savings goals, recurring rules, search, CSV/JSON export, sample-data
loading, settings, the first-run walkthrough and local-first persistence.

**Out of scope:** multi-user accounts, server sync, receipt OCR, bank/UPI feeds and
multi-currency ledgers. Spendly tracks one currency at a time — changing the currency
re-labels amounts, it does not convert them.

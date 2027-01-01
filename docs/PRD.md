# Spendly — Product Requirements Document

**Product:** Spendly — Personal Expense Tracking Mobile Application
**Document type:** PRD (product rationale, architecture and diagrams)
**Version:** 2.0
**Status:** Implemented (Phases 1 & 2 shipped)
**Last updated:** 2027-01-01
**Companion document:** [`docs/REQUIREMENTS.md`](./REQUIREMENTS.md) — the normative requirement list (`FR-xx`, `DR-xx`, `NFR-xx`)

> **Diagrams.** Every diagram in this document ships as a rendered PNG in
> [`docs/images/`](./images) — captured at 2× so it stays crisp on retina screens and
> legible in any Markdown viewer, including ones that do not render Mermaid. The Mermaid
> source is kept in a collapsible block beneath each image, so the diagrams stay editable,
> reviewable and diffable. All 26 PRD diagrams plus the SRS traceability diagram are
> render-verified against the real Mermaid parser.

---

## 1. Overview

### 1.1 Problem

An India-based salaried user spends across UPI, cards, wallets and cash, then has no single
place that answers three questions: *where did this month's money go, am I still inside my
budget, and am I on track for what I am saving for?* Bank apps show transactions but no
budgets, goals or category insight; spreadsheets demand discipline the user does not have.

### 1.2 Solution

Spendly is a mobile-first, local-first expense tracker that opens straight onto a rupee
dashboard, makes logging a spend a two-tap job, and turns that data into budgets, charts,
savings goals and auto-posted recurring bills — with no account, no server, and no data
leaving the phone.

### 1.3 Goals and success metrics

| Goal | Metric | Target |
| --- | --- | --- |
| Frictionless capture | Interactions to log a spend from the dashboard | ≤ 4 |
| Budget awareness | Sessions that view the budget progress bars | ≥ 60% |
| Habit | Users logging ≥ 3 transactions in a week | ≥ 50% |
| Trust | Data leaving the device | 0 bytes |
| Performance | Time to interactive on a mid-range phone, warm cache | < 1 s |

### 1.4 Non-goals

Multi-user accounts, cloud sync, bank/UPI feeds, receipt OCR, and multi-currency ledgers.
Spendly tracks one currency at a time; changing the currency re-labels amounts, it does not
convert them.

---

## 2. Personas

![Diagram — 2. Personas](images/prd-01-personas.png)

<details>
<summary>Mermaid source</summary>

```mermaid
graph LR
    P1["Ananya, 26<br/>Salaried tracker<br/>UPI for everything"]
    P2["Rahul, 34<br/>Budget planner<br/>rent + EMI + family"]
    P3["Meera, 29<br/>Goal setter<br/>saving for a trip"]
    P4["Bill payer<br/>wants rent and OTT auto-logged"]
    P1 --> Needs1["Needs: fast logging, month view, search"]
    P2 --> Needs2["Needs: category limits, alerts, trend"]
    P3 --> Needs3["Needs: goals, progress, contributions"]
    P4 --> Needs4["Needs: recurring rules, no manual re-entry"]
```

</details>

| Persona | Behaviour | Jobs to be done | Requirements |
| --- | --- | --- | --- |
| **Ananya** — everyday tracker | Logs 2–4 spends a day, mostly UPI | Log in seconds; see the month at a glance; find an old entry | FR-04, FR-03, FR-11, FR-14 |
| **Rahul** — budget planner | Sets a monthly ceiling and per-category limits | Know what is left; be warned before overspending | FR-08, FR-09, FR-12 |
| **Meera** — goal setter | Saves for a laptop and a trip | Track progress; add contributions | FR-15, FR-16 |
| **Bill payer** | Pays rent, broadband, subscriptions monthly | Stop re-entering the same rows | FR-17, FR-18, FR-19 |
| **Data owner** | Backs up before changing phones | Export, re-import, reset; trust the storage layer | FR-20, FR-21, FR-22, FR-23 |

---

## 3. Information architecture

### 3.1 Navigation map

Six tabs, one screen each, with modal sheets for every mutation.

![Diagram — 3.1 Navigation map](images/prd-02-navigation-map.png)

<details>
<summary>Mermaid source</summary>

```mermaid
graph TD
    Boot(["App boot"]) --> Home["Home — Overview<br/>hero, stats, trend, recent"]
    Home <--> Activity["Activity — Transactions<br/>day groups, search, filters"]
    Home <--> Budgets["Budgets<br/>monthly limit + category limits"]
    Home <--> Plan["Plan<br/>goals + recurring rules"]
    Home <--> Reports["Reports<br/>trend, donut, monthly bars"]
    Home <--> Settings["Settings<br/>currency, theme, storage, data"]

    Home -->|FAB| TxForm["Sheet: add expense / income"]
    Activity -->|row tap| TxEdit["Sheet: edit transaction"]
    Budgets -->|category tap| BudgetForm["Sheet: set category budget"]
    Plan -->|Add goal| GoalForm["Sheet: new goal"]
    Plan -->|Contribute| ContributeForm["Sheet: contribute to goal"]
    Plan -->|Add rule| RuleForm["Sheet: new recurring rule"]

    TxEdit -->|Delete| Confirm["Confirm dialog"]
    Confirm -->|Removed| Undo["Toast with Undo"]
    GoalForm -->|Delete| Confirm
    RuleForm -->|Delete| Confirm
    Settings -->|Export CSV| CsvFile["CSV download"]
    Settings -->|Backup| JsonFile["JSON download"]
    Settings -->|Reset| Confirm
```

</details>

### 3.2 Screen inventory

| Tab | Route key | Screen renderer | Key content |
| --- | --- | --- | --- |
| Home | `home` | `renderHome()` | Month stepper, budget alert banner, hero (spent / income / net / delta), monthly-budget card, four stat tiles, 30-day trend line, category donut, goal strip, five recent rows |
| Activity | `transactions` | `renderTransactions()` | Month stepper, search field, all-months scope switch, type / category / sort filters, day-grouped list with subtotals, result count and running total |
| Budgets | `budgets` | `renderBudgets()` | Overall monthly budget card, category progress rows with warning and over states, "Add a budget" chips for unbudgeted categories |
| Plan | `plan` | `renderPlan()` | Summary tiles (goals, set aside, recurring out, due now), goal cards with progress, recurring rules with pause switches and a **Post due** action |
| Reports | `reports` | `renderReports()` | Six-month income-versus-expense bars, category breakdown, four insight tiles, largest single expense, top merchants and notes |
| Settings | `settings` | `renderSettings()` | Profile, currency, overall monthly budget, theme, export / import / sample / clear, walkthrough replay, storage engine card |

One surface is not a tab: the **first-run walkthrough** (FR-25) is a modal overlay
mounted in `#tour-root`, above the tab bar, that introduces the six tabs and is
replayable from Settings.

### 3.3 State model

![Diagram — 3.3 State model](images/prd-03-app-state-model.png)

<details>
<summary>Mermaid source</summary>

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Booting : page load
    Booting --> Painting : Store.load() from mirror
    Painting --> Hydrating : Store.hydrate(cb)
    Hydrating --> Ready : snapshot adopted
    Ready --> Ready : tab change / sheet open / filter
    Ready --> Ready : mutation (add, edit, delete, contribute, post due)
    Ready --> Ready : theme or currency change
    Ready --> Booting : reset (seed) / reset (empty)
    Ready --> [*] : tab closed
```

</details>

---

## 4. Feature specifications

### 4.1 Home — Overview (FR-03)

![Diagram — 4.1 Home — Overview (FR-03)](images/prd-04-home-data-flow.png)

<details>
<summary>Mermaid source</summary>

```mermaid
flowchart LR
    M[("transactions")] --> T["monthTotals(key)<br/>spent, income, net"]
    M --> C["categoryTotals(key)"]
    M --> D["dailyTrend(key, 30)"]
    B[("budgets")] --> S["budgetStatus(key)<br/>used, remaining, state"]
    T --> Hero["Hero card<br/>spent · delta pill vs last month"]
    T --> Stats["Stat tiles<br/>daily average · days left"]
    S --> BudgetCard["Monthly-budget card<br/>progress + left / over"]
    S --> OnTrack["Budgets-on-track tile"]
    D --> Trend["trendChart — 30-day spending line"]
    C --> Donut["donutChart — where it went"]
    C --> Top["Top-category tile"]
```

</details>

Acceptance: the hero shows what was spent this month alongside income, net and the row count,
plus a signed delta pill against the previous month; the monthly-budget card reports what is
left — or what is over — in words, and raises an alert banner at 80% and again when the budget
is exceeded; below it sit four tiles (daily average, days left, top category, budgets on track),
a 30-day spending line, a category donut, a goal strip that appears only once a goal exists,
and the five most recent rows. When there is no data the screen shows an actionable empty state
rather than zeros.

### 4.2 Capture flow (FR-04, FR-05, FR-06, FR-13)

![Diagram — 4.2 Capture flow (FR-04, FR-05, FR-06, FR-13)](images/prd-05-capture-sequence.png)

<details>
<summary>Mermaid source</summary>

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant A as app.js
    participant S as Store
    participant L as localStorage
    participant D as Db / IndexedDB

    U->>A: Tap FAB
    A->>A: openTxSheet(null) — draft {type: expense, method: upi}
    U->>A: Type amount, pick category, note
    U->>A: Save
    A->>A: validate → focusable #error-summary on failure
    A->>S: addTransaction(draft)
    S->>S: push row {id, month: date.slice(0,7)}
    S->>L: writeCache() — synchronous mirror
    S->>S: scheduleDbWrite() — 250 ms debounce
    A->>A: render() + toast("Expense added" with Undo)
    Note over S,D: after the debounce elapses
    S->>D: Db.writeState(state)
    D-->>S: oncomplete → true
```

</details>

| Rule | Behaviour |
| --- | --- |
| Defaults | Type `expense`, payment method `upi`, date today, currency INR. |
| Type switch | Rebuilds the form in place and preserves everything already typed, including in edit mode. |
| Validation | Amount must be a positive number; category must be chosen. Errors collect into a focusable summary. |
| Delete | Always asks for confirmation, then offers Undo in the toast; Undo restores the identical row. |

### 4.3 Budgets (FR-08, FR-09)

![Diagram — 4.3 Budgets (FR-08, FR-09)](images/prd-06-budget-states.png)

<details>
<summary>Mermaid source</summary>

```mermaid
flowchart TD
    Spend["Category spend this month"] --> Pct["used = spent / limit"]
    Limit["Category budget"] --> Pct
    Pct --> State{"Progress state"}
    State -->|"used < 0.8"| OK["Normal — progress bar"]
    State -->|"0.8 ≤ used < 1"| Warn["Warning — icon + text, not hue alone"]
    State -->|"used ≥ 1"| Over["Over budget — icon + text + remaining negative"]
```

</details>

Acceptance: the overall monthly budget and every per-category limit are edited through the same
sheet, whether from the Budgets card, the Home card or a chip; each progress row carries a text
badge plus a "left" or "over" line, so the state never rests on hue alone; categories that have
no limit yet are offered as one-tap chips under **Add a budget**; and the header totals the
budgeted spend against the budgeted amount.

### 4.4 Reports (FR-12)

![Diagram — 4.4 Reports (FR-12)](images/prd-07-reports-data-flow.png)

<details>
<summary>Mermaid source</summary>

```mermaid
graph LR
    Data[("transactions")] --> Bars["monthlyBars — 6-month income vs expense"]
    Data --> CatBars["categoryBars — spend by category"]
    Data --> Tiles["Insight tiles — savings rate, daily average,<br/>6-month spend, vs last month"]
    Data --> Biggest["Largest single expense<br/>note · date · category"]
    Data --> Notes["topNotes — top merchants and notes"]
    Bars --> T1[".dtable fallback"]
    CatBars --> T2[".dtable fallback"]
```

</details>

Every chart is `role="img"` with an accessible name and is paired with a toggleable data
table (NFR-02) — no value is reachable only through colour. The 30-day spending line lives on
Home (§4.1); Reports answers the month-over-month and "what should I stop doing" questions
instead, and each figure is derived from the rows of the visible month.

### 4.5 Goals (FR-15, FR-16)

| Field | Type | Rule |
| --- | --- | --- |
| `name` | text | Required; defaults to "Savings goal" if blank. |
| `target` | number | Absolute, 2 decimals, in rupees. |
| `saved` | number | Clamped at ≥ 0; may exceed the target (progress clamps at 100%). |
| `deadline` | date \| null | Optional; drives the "when" line on the card. |
| `icon` / `color` | enum | Chips in the sheet write straight onto the live draft so the pick survives Save. |
| `createdAt` | date | Set automatically. |

![Diagram — 4.5 Goals (FR-15, FR-16)](images/prd-08-goal-lifecycle.png)

<details>
<summary>Mermaid source</summary>

```mermaid
stateDiagram-v2
    [*] --> Created : addGoal(name, target, deadline, icon, color)
    Created --> Saving : contributeGoal(id, amount)
    Saving --> Saving : saved < target
    Saving --> Complete : saved >= target
    Complete --> Saving : contribution added and target raised
    Created --> [*] : removeGoal(id) after confirm
    Saving --> [*] : removeGoal(id) after confirm
    Complete --> [*] : removeGoal(id) after confirm
```

</details>

### 4.6 Recurring engine (FR-17 – FR-19)

![Diagram — 4.6 Recurring engine (FR-17 – FR-19)](images/prd-09-recurring-lifecycle.png)

<details>
<summary>Mermaid source</summary>

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Scheduled : addRecurring(nextDate, frequency)
    Scheduled --> Due : today >= nextDate
    Due --> Posted : runRecurring() pushes transaction {auto: true, ruleId}
    Posted --> Scheduled : advanceDate() — weekly +7d, monthly clamped
    Scheduled --> Paused : toggle off (active = false)
    Paused --> Scheduled : toggle on (active = true)
    Scheduled --> [*] : removeRecurring() after confirm
    Paused --> [*] : removeRecurring() after confirm
```

</details>

| Rule | Behaviour |
| --- | --- |
| Frequency | `weekly` advances 7 days; `monthly` advances one calendar month. |
| Month-end | A rule anchored on the 31st clamps to the 30th, the 28th, or the 29th in a leap February — it never skips a month. |
| Idempotence | Posting only happens while `nextDate <= today`, and `nextDate` advances in the same pass, so a second run posts nothing. |
| Safety bound | At most 60 occurrences are posted per rule per run, so a long-neglected rule cannot flood the ledger. |
| Visibility | Auto-posted rows carry an "auto" tag in the transaction list. |
| Manual control | The **Post due** action lets the user run the engine on demand. |

### 4.7 First-run walkthrough (FR-25)

A short modal overlay that opens once on a fresh install and points at each of the
six tabs in turn, so a new user learns what the shell does before they have any
data to look at. It is replayable from Settings for ever afterwards.

![Diagram — 4.7 First-run walkthrough (FR-25)](images/prd-10-onboarding-walkthrough.png)

<details>
<summary>Mermaid source</summary>

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Closed : boot with settings.tourSeen = true
    [*] --> Welcome : boot with settings.tourSeen = false
    Welcome --> Tabs : Next, or ArrowRight
    Tabs --> Tabs : Next, Back, arrow keys or a tab shortcut
    Tabs --> Closed : Start tracking after the sixth tab
    Tabs --> Closed : Skip, or Escape from any step
    Welcome --> Closed : Skip, or Escape
    Closed --> Welcome : Replay the walkthrough in Settings
    Closed --> [*]
```

</details>

| Step | Heading | What it says | Content from |
| --- | --- | --- | --- |
| 1 | Meet Spendly | Welcome card: this takes a few seconds and can be replayed from Settings. | `TOUR_INTRO` |
| 2 | Overview | The month at a glance — spent, budget left, newest entries. | `TABS[0].blurb` |
| 3 | Transactions | Every row, filterable by type, category and date, searchable across all months. | `TABS[1].blurb` |
| 4 | Budgets | A monthly ceiling plus a limit per category, with progress bars that change colour. | `TABS[2].blurb` |
| 5 | Goals & recurring | Savings goals with contributions, and rules that post rent, bills and salary. | `TABS[3].blurb` |
| 6 | Reports | Category breakdown, month-over-month bars, 30-day spending line. | `TABS[4].blurb` |
| 7 | Settings | Currency, theme, name, backup and restore, storage engine. | `TABS[5].blurb` |

| Rule | Behaviour |
| --- | --- |
| Trigger | `init()` opens it from inside the `Store.hydrate()` callback when `settings.tourSeen` is falsy, so a returning user whose cache was cleared but whose database snapshot says "seen" is not walked through a second time. |
| Never drifts | Each step's copy is read from the same `TABS` array that builds the tab bar, so the walkthrough cannot describe a tab that does not exist. |
| Persistence | Skipping and finishing both write `tourSeen: true` through `Store.updateSettings()`, so the flag round-trips through IndexedDB like every other setting. |
| Replayable | Settings carries an "Introduction" card with **Replay the walkthrough**, which reopens it at step 1 without clearing the flag. |
| Keyboard | `ArrowRight`/`ArrowLeft` change step, `Escape` skips, and `Tab` is trapped inside the dialog. |
| Focus | Focus moves to the step heading (`tabindex="-1"`) on every step, so assistive tech announces the new step. The heading is not keyboard reachable, so it carries no focus ring. |
| Layering | `z-index: 300` clears every other fixed layer: scrim 90, sheet 100, toasts 120, skip link 200, tab bar 30. |

---

## 5. Data architecture

This section is the reference cited by the data layer
([store.js](../assets/js/store.js#L9), [db.js](../assets/js/db.js#L4)). IndexedDB is the
system of record; a `localStorage` mirror is maintained in parallel.

### 5.1 System context (C4 level 1)

![Diagram — 5.1 System context (C4 level 1)](images/prd-11-c4-context.png)

<details>
<summary>Mermaid source</summary>

```mermaid
flowchart LR
    User["Person: Spendly user<br/>India-first, mobile"]
    App["System: Spendly<br/>mobile web app, single page<br/>no server, no account"]
    IDB[("IndexedDB<br/>database 'spendly' v1<br/>6 object stores")]
    LS[("localStorage mirror<br/>key 'spendly.data.v1'")]
    Fonts["Google Fonts<br/>IBM Plex Sans"]

    User -->|"logs spends, sets budgets,<br/>reviews charts, exports data"| App
    App -->|"read on boot / write on change"| IDB
    App -->|"synchronous mirror +<br/>pre-paint theme read"| LS
    App -.->|"typeface only"| Fonts
```

</details>

### 5.2 Container view (C4 level 2)

![Diagram — 5.2 Container view (C4 level 2)](images/prd-12-c4-container.png)

<details>
<summary>Mermaid source</summary>

```mermaid
flowchart TB
    subgraph Browser["Browser — no build step, no server"]
        HTML["index.html<br/>shell, pre-paint theme script,<br/>5 deferred scripts"]
        CSS["assets/css/theme.css<br/>design tokens, glass surfaces,<br/>charts, tables, motion"]
        subgraph JS["assets/js"]
            DB["db.js<br/>IndexedDB gateway<br/>open · readState · writeState · clear"]
            STORE["store.js<br/>state · CRUD · aggregates ·<br/>money · CSV/JSON · hydrate"]
            CHARTS["charts.js<br/>trendChart · donutChart ·<br/>monthlyBars · categoryBars · sparkline"]
            ICONS["icons.js<br/>inline SVG set + aliases"]
            APP["app.js<br/>screens · sheets · toasts ·<br/>delegated event handling"]
        end
    end

    HTML --> CSS
    HTML -->|"defer 1"| DB
    HTML -->|"defer 2"| STORE
    HTML -->|"defer 3"| CHARTS
    HTML -->|"defer 4"| ICONS
    HTML -->|"defer 5"| APP

    STORE -->|"window.Db"| DB
    CHARTS -.->|"window.Store lookups"| STORE
    APP -->|"window.Store"| STORE
    APP -->|"window.Charts"| CHARTS
    APP -->|"window.Icons"| ICONS
```

</details>

**Load order is a hard dependency:** `db.js` must evaluate before `store.js`, because the
store's boot step calls into the database gateway.

### 5.3 Entity-relationship diagram

![Diagram — 5.3 Entity-relationship diagram](images/prd-13-erd.png)

<details>
<summary>Mermaid source</summary>

```mermaid
erDiagram
    CATEGORIES ||--o{ TRANSACTIONS : "classifies"
    CATEGORIES ||--o| BUDGETS : "limits"
    RECURRING ||--o{ TRANSACTIONS : "auto-posts"

    TRANSACTIONS {
        string id PK "uid('t')"
        string type "expense | income"
        float amount "abs, 2dp"
        string categoryId FK "→ CATEGORIES.id"
        string date "YYYY-MM-DD"
        string month "derived: date[0:7]"
        string note "free text"
        string method "upi | card | cash | netbanking | wallet"
        boolean auto "true when engine-posted"
        string ruleId FK "→ RECURRING.id when auto"
    }

    CATEGORIES {
        string id PK "food, transport, …"
        string name "display label"
        string type "expense | income"
        string icon "icons.js key"
        string color "hex"
    }

    BUDGETS {
        string categoryId PK "→ CATEGORIES.id"
        float amount "monthly ceiling"
    }

    GOALS {
        string id PK "uid('g')"
        string name "display label"
        float target "2dp, absolute"
        float saved "2dp, clamped at 0"
        string icon "icons.js key"
        string color "hex"
        string deadline "YYYY-MM-DD or null"
        string createdAt "YYYY-MM-DD"
    }

    RECURRING {
        string id PK "uid('r')"
        string type "expense | income"
        float amount "2dp, absolute"
        string categoryId FK "→ CATEGORIES.id"
        string note "free text"
        string method "defaults to upi"
        string frequency "weekly | monthly"
        int dayOfMonth "monthly anchor"
        string nextDate "YYYY-MM-DD"
        boolean active "pause / resume"
    }

    META {
        string key PK "settings | schemaVersion | updatedAt"
        any value "object | number | string"
    }
```

</details>

`GOALS` and `META` have no foreign keys — goals are independent of categories, and `meta`
holds the singleton settings document plus bookkeeping keys.

### 5.4 Object store catalogue

| Store | Key path | Indexes | Cardinality | Written by |
| --- | --- | --- | --- | --- |
| `transactions` | `id` | `month`, `date`, `categoryId`, `type` | Hundreds | `addTransaction`, `updateTransaction`, `removeTransaction`, `restoreTransaction`, `runRecurring` |
| `categories` | `id` | — | 15 (11 expense, 4 income) | seed / import |
| `budgets` | `categoryId` | — | ≤ 11 | `setBudget` |
| `goals` | `id` | `createdAt` | User-defined | `addGoal`, `updateGoal`, `contributeGoal`, `removeGoal` |
| `recurring` | `id` | `nextDate` | User-defined | `addRecurring`, `updateRecurring`, `removeRecurring` |
| `meta` | `key` | — | 3 rows | `settings`, `schemaVersion`, `updatedAt` |

**Why these indexes exist:** `month` backs the dashboard and Activity month roll-ups,
`categoryId` backs the budget drill-down, `type` backs income/expense splits, `date` backs
the 30-day trend, `nextDate` backs the due-rule scan, and `createdAt` backs goal ordering.
Nothing else is indexed, because nothing else is queried.

### 5.5 Dual-persistence data flow (DR-05 … DR-08)

![Diagram — 5.5 Dual-persistence data flow (DR-05 … DR-08)](images/prd-14-dual-persistence-flow.png)

<details>
<summary>Mermaid source</summary>

```mermaid
flowchart TD
    MUT["Mutation<br/>add · edit · delete · contribute · post due · settings"]
    MEM["In-memory state<br/>store.js 'state'"]
    CACHE["writeCache()<br/>localStorage 'spendly.data.v1'"]
    DEB{"scheduleDbWrite()<br/>debounced 250 ms"}
    PERSIST["persistNow() → Db.writeState(state)"]
    IDB[("IndexedDB 'spendly' v1<br/>system of record")]
    PAINT["Pre-paint theme script<br/>reads mirror synchronously"]
    HYDR["hydrate() on next boot"]
    FLUSH["flush() / Settings 'write now'"]

    MUT --> MEM
    MEM --> CACHE
    MEM --> DEB
    DEB --> PERSIST
    FLUSH --> PERSIST
    PERSIST --> IDB
    CACHE --> PAINT
    IDB --> HYDR
    HYDR --> MEM
```

</details>

**Why keep two copies.** IndexedDB is asynchronous, and the shell must pick the right theme
*before* first paint to avoid a flash — that read has to be synchronous. The mirror also
keeps the product usable where IndexedDB is blocked. The database always wins on boot
(DR-02), so a stale mirror can never resurrect deleted data.

### 5.6 Sequence — boot and hydrate (DR-02, DR-06)

![Diagram — 5.6 Sequence — boot and hydrate (DR-02, DR-06)](images/prd-15-boot-hydrate-sequence.png)

<details>
<summary>Mermaid source</summary>

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant H as index.html
    participant S as store.js
    participant L as localStorage
    participant D as db.js
    participant I as IndexedDB

    U->>H: open the app
    H->>L: getItem('spendly.data.v1')
    L-->>H: saved theme (or nothing)
    H->>H: set data-theme before first paint
    H->>S: Store.load()
    S->>L: getItem('spendly.data.v1')
    alt mirror exists
        L-->>S: snapshot JSON
        S->>S: normalize() then paint immediately
    else first run
        S->>S: buildSeed() then runRecurring()
        S->>L: writeCache()
    end
    H->>S: Store.hydrate(callback)
    S->>D: Db.supported() then readState()
    D->>I: open('spendly', 1) — create 6 stores + indexes
    I-->>D: rows from every store
    D-->>S: { empty, settings, categories, budgets, transactions, goals, recurring }
    alt snapshot is empty
        S->>S: runRecurring() then persistNow()
        S-->>H: done(false) — no repaint needed
    else snapshot has data
        S->>S: state = normalize(snapshot), then writeCache(), then runRecurring()
        S-->>H: done(true)
        H->>H: render() once — adopt the authoritative data
    end
```

</details>

The repaint is conditional (`done(true)` only when the data actually changed) so the first
paint stays cheap and flash-free.

### 5.7 Sequence — save a transaction (DR-05, DR-07)

![Diagram — 5.7 Sequence — save a transaction (DR-05, DR-07)](images/prd-16-save-sequence.png)

<details>
<summary>Mermaid source</summary>

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant A as app.js
    participant S as store.js
    participant L as localStorage
    participant D as db.js
    participant I as IndexedDB

    U->>A: submit the add-expense sheet
    A->>A: validate — on failure focus #error-summary
    A->>S: addTransaction(draft)
    S->>S: push { id, month: date.slice(0, 7), … }
    S->>L: writeCache() — synchronous, never blocks
    S->>S: scheduleDbWrite() — 250 ms debounce
    S-->>A: the new row
    A->>A: render() + toast with Undo
    Note over S,I: the timer fires after the user stops editing
    S->>D: Db.writeState(state)
    D->>I: one readwrite transaction
    Note over D,I: clear all 6 stores, then put the snapshot
    I-->>D: transaction.oncomplete
    D-->>S: true
```

</details>

### 5.8 Sequence — write failure and degradation (DR-08)

![Diagram — 5.8 Sequence — write failure and degradation (DR-08)](images/prd-17-degradation-sequence.png)

<details>
<summary>Mermaid source</summary>

```mermaid
sequenceDiagram
    autonumber
    participant S as store.js
    participant D as db.js
    participant L as localStorage
    actor U as User

    S->>D: Db.supported()
    alt IndexedDB available
        D-->>S: true
        S-->>S: mode() = 'IndexedDB'
    else blocked (private mode, file://, jsdom)
        D-->>S: false
        S->>S: hydrate() resolves immediately with done(false)
        S->>L: writes continue to the mirror only
        S-->>U: Settings › Storage shows engine = localStorage
    end
    Note over S,L: A blocked write is a degraded mode, not a data loss — the session
    Note over S,L: keeps working in memory and in the mirror until storage is available.
```

</details>

### 5.9 Data-flow diagram (level 1)

![Diagram — 5.9 Data-flow diagram (level 1)](images/prd-18-dfd-level-1.png)

<details>
<summary>Mermaid source</summary>

```mermaid
flowchart LR
    U["User"]

    U -->|"transaction details"| P1["1.0 Capture<br/>and validate"]
    P1 -->|"invalid: field + summary"| U
    P1 -->|"valid row"| D1[("transactions")]

    U -->|"query + scope + filters"| P2["2.0 Search and filter"]
    D1 --> P2 --> U

    D1 --> P3["3.0 Aggregate<br/>totals, trends, donut"]
    P3 --> U

    D2[("budgets")] --> P4["4.0 Budget check<br/>used, warning, over"]
    D1 --> P4 --> U

    D3[("recurring")] --> P5["5.0 Recurring engine<br/>due scan + post + advance"]
    P5 -->|"auto rows"| D1

    D1 --> P6["6.0 Export<br/>CSV / JSON"]
    P6 --> U

    D4[("goals")] --> P7["7.0 Goal progress<br/>ratio, remaining, complete"]
    P7 --> U

    U -->|"contribution"| P7 --> D4

    D5[("meta: settings")] --> P8["8.0 Money formatting<br/>locale, symbol, lakh/crore"]
    P8 --> U
```

</details>

### 5.10 Money and currency rules (FR-01, FR-02)

![Diagram — 5.10 Money and currency rules (FR-01, FR-02)](images/prd-19-money-rules.png)

<details>
<summary>Mermaid source</summary>

```mermaid
flowchart TD
    In["A number to display"] --> Cur{"settings.currency"}
    Cur -->|"INR (default, FR-01)"| Inr["locale en-IN<br/>symbol ₹"]
    Cur -->|"USD / GBP / SGD / AUD"| En["en-US / en-GB / en-SG / en-AU"]
    Cur -->|"EUR"| De["locale de-DE"]
    Cur -->|"AED"| Ar["locale ar-AE"]
    Cur -->|"JPY"| Jp["locale ja-JP — 0 decimals"]
    Cur -->|"CNY"| Zh["locale zh-CN"]

    Inr --> Plain["money(value)<br/>≥ ₹1,000 → no paise<br/>&lt; ₹1,000 → 2 decimals"]
    Inr --> Compact["moneyCompact(value)<br/>lakh / crore, symbol always shown"]
    En --> Compact
    De --> Compact

    Plain --> Ex["₹1,23,457 · ₹999.50 · -₹450"]
    Compact --> Ex2["₹2.5 Cr · ₹2.5 L · ₹8.5k · ₹5k"]
```

</details>

| Rule | Example |
| --- | --- |
| Lakh/crore grouping at full precision | `₹1,23,457` |
| Paise kept below ₹1,000 | `₹999.50` |
| Paise dropped at ₹1,000 and above | `₹1,23,457` (not `₹1,23,456.79`) |
| Compact with symbol, lakh/crore | `₹2.5 L`, `₹2.5 Cr`, `₹8.5k`, `₹5k` |
| Negative and signed forms | `-₹450` in lists, `+₹2,000` where a positive delta is worth emphasising |
| JPY | zero decimals (`¥12,000`) |

Because `moneyCompact()` always carries the symbol, a compact figure can never be mistaken
for a plain count — it appears on stat cards and quick-add chips, not just chart axes.

### 5.11 Export formats

![Diagram — 5.11 Export formats](images/prd-20-export-formats.png)

<details>
<summary>Mermaid source</summary>

```mermaid
flowchart LR
    S[("state")] --> Csv["exportCsv()"]
    S --> Json["exportJson()"]
    Csv --> C1["Header: Date,Type,Category,<br/>Note,Method,Amount,Currency"]
    Csv --> C2["Amounts are plain decimals<br/>(no symbol) so sheets parse them"]
    Csv --> C3["csvCell() quotes values<br/>containing , &quot; or newline"]
    Json --> J1["Full snapshot:<br/>settings, categories, budgets,<br/>goals, recurring, transactions"]
    J1 --> Imp["importJson() → normalize()<br/>→ writeCache() + persistNow()"]
```

</details>

### 5.12 Deployment

![Diagram — 5.12 Deployment](images/prd-21-deployment.png)

<details>
<summary>Mermaid source</summary>

```mermaid
flowchart LR
    Src["Source tree<br/>index.html + assets/"] --> Static["Static host / CDN<br/>or opened from file://"]
    Static --> SW["No service worker required<br/>data already lives on the device"]
    Static --> Br["Browser session"]
    Br --> IDBw[("IndexedDB<br/>per-origin")]
    Br --> LSw[("localStorage<br/>per-origin")]
    Br -.->|"typeface request only"| Net["fonts.googleapis.com"]
```

</details>

No API, no database server, no build pipeline. Data is scoped to the origin, which is why
Settings can honestly report the engine and the schema back to the user.

---

## 6. Experiences

### 6.1 End-to-end user journey

![Diagram — 6.1 End-to-end user journey](images/prd-22-user-journey.png)

<details>
<summary>Mermaid source</summary>

```mermaid
journey
    title First week with Spendly (INR default)
    section Start
      Open the app: 5: User
      See a rupee dashboard already populated: 5: User
    section First entries
      Tap + and log a Swiggy order: 4: User
      Pick UPI, save: 5: User
      Log an auto ride and a metro top-up: 4: User
    section Stay inside budget
      Set a Groceries limit: 4: User
      Watch the progress bar turn amber: 5: User
    section Plan ahead
      Create a Goa trip goal: 4: User
      Contribute ₹2,500 in one tap: 5: User
      Add a monthly rent rule: 4: User
    section Review
      Open Reports: 5: User
      Export CSV for the accountant: 5: User
```

</details>

### 6.2 Task flow — logging a spend

![Diagram — 6.2 Task flow — logging a spend](images/prd-23-log-spend-task-flow.png)

<details>
<summary>Mermaid source</summary>

```mermaid
flowchart TD
    Start(["User sees an expense"]) --> Tap["Tap FAB"]
    Tap --> Form["Sheet opens: expense / UPI / today"]
    Form --> Amt{"Amount valid?"}
    Amt -->|no| Err["Focusable error summary"]
    Err --> Form
    Amt -->|yes| Cat{"Category chosen?"}
    Cat -->|no| Err
    Cat -->|yes| Save["Save"]
    Save --> Mirror["Mirror written synchronously"]
    Mirror --> Toast["Toast: added · Undo"]
    Toast --> Later["Debounced IndexedDB write"]
    Later --> Done(["Row visible in Activity"])
```

</details>

### 6.3 Empty, error and edge states

| State | Trigger | Experience |
| --- | --- | --- |
| First run | No mirror, no database | Seeded rupee dataset so charts and budgets are demonstrable; the user can reset to an empty account. |
| Empty account | Reset → empty | Purposeful empty state with a prompt to add the first expense, not a zeroed dashboard. |
| Validation error | Bad amount or missing category | Focus moves to `#error-summary`; the offending field gets `aria-invalid` and a hint. |
| Over budget | Spend ≥ limit | Progress bar switches to the over state with an icon and text — never colour alone. |
| Storage blocked | IndexedDB unavailable | App works on the mirror; Settings reports `localStorage` as the live engine. |
| Deleted row | Delete confirmed | Undo restores the exact row, including auto-derived `month`. |
| Rule backlog | Long-untouched rule | Bounded to 60 posts per run so the ledger cannot flood. |

---

## 7. Cross-cutting concerns

### 7.1 Accessibility (NFR-01 … NFR-03)

![Diagram — 7.1 Accessibility (NFR-01 … NFR-03)](images/prd-24-accessibility-mindmap.png)

<details>
<summary>Mermaid source</summary>

```mermaid
mindmap
  root((Accessible by default))
    Touch
      Hit areas of 44px or more
      Switch is 44x44 button around a 40x24 track
    Keyboard
      Skip link to the main screen
      Focusable error summary
      Logical tab order
    Assistive tech
      Switch role with aria-checked
      aria-pressed on every chip
      Charts exposed as named images
      Data table fallback per chart
    Perception
      No information by colour alone
      Contrast of at least 4.5 to 1 in both themes
      Signed amounts, not just red and green
```

</details>

### 7.2 Motion, contrast and performance (NFR-04 … NFR-06)

| Concern | Implementation |
| --- | --- |
| Reduced motion | `prefers-reduced-motion: reduce` collapses every transition to zero duration. |
| High contrast | `prefers-contrast: more` strengthens borders and muted text. |
| No flash | Theme is applied by an inline pre-paint script reading the mirror. |
| Cheap writes | Mirror write is synchronous but tiny; IndexedDB writes are debounced 250 ms. |
| Optional heavy work | Charts are built only when their screen renders. |

### 7.3 Privacy (NFR-08)

No account, no analytics beacon, no API. The only outbound request is the typeface. Because
storage is per-origin and never uploaded, the Settings storage card is a statement of fact
rather than a promise.

---

## 8. Release plan

![Diagram — 8. Release plan](images/prd-25-release-gantt.png)

<details>
<summary>Mermaid source</summary>

```mermaid
gantt
    title Spendly delivery plan
    dateFormat YYYY-MM-DD
    axisFormat %b %d
    section Phase 1 — Core
    Shell, tokens, navigation      :done, p1a, 2026-12-20, 3d
    Capture, edit, delete, undo    :done, p1b, after p1a, 4d
    Dashboard, budgets, charts     :done, p1c, after p1b, 5d
    section Phase 2 — Depth
    INR default and Indian wording :done, p2a, 2027-01-01, 1d
    IndexedDB as system of record  :done, p2b, after p2a, 2d
    Goals, recurring engine, CSV   :done, p2c, after p2b, 2d
    Requirements and PRD           :active, p2d, after p2c, 1d
    section Phase 3 — Candidate
    Category editing UI            :p3a, after p2d, 3d
    Recurring backlog recovery     :p3b, after p3a, 2d
```

</details>

### 8.1 Requirement coverage

![Diagram — 8.1 Requirement coverage](images/prd-26-requirement-coverage-pie.png)

<details>
<summary>Mermaid source</summary>

```mermaid
pie showData
    title Functional requirements by area (27 total)
    "Money and currency" : 3
    "Capture, browse and manage" : 7
    "Budgets and alerts" : 3
    "Search and reports" : 3
    "Planning: goals and recurring" : 5
    "Portability and settings" : 4
    "Onboarding" : 1
    "Accessibility" : 1
```

</details>

---

## 9. Risks and mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Browser blocks IndexedDB | No durable store | Mirror keeps the session alive; engine is reported in Settings (DR-08). |
| User clears site data | Total loss | JSON backup/restore is one tap away (FR-21). |
| Stale mirror after an external change | Wrong numbers on first paint | Database always wins on boot and the UI repaints once (DR-02). |
| Month-end rules silently skipping | Missing rent entry | `addMonthsClamped()` clamps instead of rolling over (FR-18). |
| Unsorted single-blob persistence | Half-saved state | One atomic transaction clears and rewrites every store (DR-05). |
| Charts excluding non-visual users | Inaccessible insight | `.dtable` fallback on every chart (NFR-02). |
| Currency mistaken for conversion | Wrong financial decisions | Currency switching is documented as re-labelling, not conversion (§1.4). |

---

## 10. Open questions

1. Should custom categories be editable from Settings, or stay a seeded set (FR-07)?
2. Should a recurring rule be able to post a *catch-up* backlog, or cap at the current period?
3. Should goals support a linked transaction, so a contribution shows in Activity as well?
4. Should the budget model support week-scoped limits alongside monthly ones?

---

## 11. Appendix — requirement map

| Area | Requirement IDs | Screen |
| --- | --- | --- |
| Money and currency | FR-01, FR-02, FR-13 | Settings, all amount surfaces |
| Capture, browse and manage | FR-04, FR-05, FR-06, FR-07, FR-10, FR-26, FR-27 | Activity + add/edit sheets, every list surface |
| Budgets and alerts | FR-03, FR-08, FR-09 | Home, Budgets |
| Search and reports | FR-11, FR-12, FR-14 | Activity, Reports |
| Planning | FR-15, FR-16, FR-17, FR-18, FR-19 | Plan |
| Portability and settings | FR-20, FR-21, FR-22, FR-23 | Settings |
| Accessibility | FR-24 | All |
| Onboarding | FR-25 | First launch, Settings |
| Data layer | DR-01 … DR-09 | `assets/js/db.js`, `assets/js/store.js` |
| Non-functional | NFR-01 … NFR-11 | `assets/css/theme.css`, whole app |

Full acceptance criteria: [`docs/REQUIREMENTS.md`](./REQUIREMENTS.md).

**Design references:** [`design-system/spendly/MASTER.md`](../design-system/spendly/MASTER.md)
— the generated master file: glassmorphism surfaces, trust-blue `#1E40AF` with profit-green
`#059669` on dark `#0F172A`, the primitive/semantic/component token layers, spacing and
typography scales, component states and variant rules — and
[`design-system/spendly/pages/app-shell.md`](../design-system/spendly/pages/app-shell.md)
for the page-level overrides, including the **IBM Plex Sans** typography substitution.

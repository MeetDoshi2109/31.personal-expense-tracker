# App Shell Page Overrides

> **PROJECT:** Spendly
> **Page Type:** Mobile app shell (installed-app UI), not a marketing landing page

> ⚠️ **IMPORTANT:** Rules in this file **override** the Master file (`design-system/spendly/MASTER.md`).
> Only deviations from the Master are documented here. For all other rules, refer to the Master.

---

## Why this override exists

The generated Master is correct for **color, style, and effects**, but two of its
recommendations come from a landing-page bias that does not fit a mobile app shell:

1. **Typography** — the generated pairing (Caveat / Quicksand, "handwritten, personal")
   is a poor fit for a finance product. Resolved with a focused
   `--domain typography "fintech finance app professional modern numbers"` search,
   which returned **"Financial Trust — IBM Plex Sans"**.
2. **Page pattern** — "Product Demo + Features" is a marketing section order
   (Hero → video → features → CTA). An app shell needs a
   bottom-navigation + scrollable-screen structure instead.

---

## Typography Overrides

Source: `search.py "fintech finance app professional modern numbers" --domain typography`

- **Heading Font:** IBM Plex Sans (600/700)
- **Body Font:** IBM Plex Sans (400/500)
- **Numbers:** IBM Plex Sans with `font-variant-numeric: tabular-nums` so money
  columns and counters stay optically aligned.
- **Mood:** financial, trustworthy, professional, corporate, banking, serious
- **Google Fonts:** https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@300;400;500;600;700&display=swap

```css
@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@300;400;500;600;700&display=swap');
```

- **Superceded:** `Caveat` (heading) and `Quicksand` (body) from the Master are **not used**.

---

## Layout Overrides

- **Pattern:** App shell — fixed top app bar + scrollable content region + fixed bottom tab bar
- **Primary navigation:** bottom tab bar, **5 items max** (Home, Transactions, Budgets, Reports, Settings)
- **Secondary action:** single "Add expense" FAB, positioned above the tab bar
- **Max content width:** 480px, centered (phone-class layout; no edge-to-edge paragraphs on tablet)
- **Spacing rhythm:** 4/8dp scale; screen gutter `--space-md` (16px); section gap `--space-lg` (24px)
- **Safe areas:** top padding for status bar, bottom padding for home-indicator / gesture bar

---

## Color Overrides

- No changes to the Master palette.
- Additive, from `--domain style "glassmorphism dark financial dashboard mobile app"`
  (Financial Dashboard style):
  - `--color-positive: #22C55E` (profit / under budget)
  - `--color-negative: #EF4444` (loss / over budget)
  - `--color-warning: #F59E0B` (needs attention / near budget limit)

---

## Accessibility Overrides (required for this app)

From `--domain ux` and `--domain web` searches:

- Charts must never encode data by hue alone — pair every series with a **label,
  distinct stroke/dash pattern, or icon**, and ship a **visible data table** fallback
  (`"accessible chart"` guidance, `Accessibility Risk: low/high` rows).
- All touch targets **≥ 44×44px** (`min-h-11 min-w-11`).
- Destructive delete requires **confirmation**, and the action is **undoable**.
- Failed forms keep **inline field errors**, add a **focusable error summary**, and
  **retain user input**.
- `prefers-reduced-motion: reduce` renders final state immediately (no stagger).

---

## Motion Notes

Master motion (Standard tier, `back.out(1.4)` stagger) is kept for **card/list
entrance only**. Per the Master's own "Do/Don't", overshoot easing is **not** applied
to dense data tables — those use a plain ease-out fade so the numbers read cleanly.

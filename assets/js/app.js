/* ==========================================================================
   Spendly — application shell, screens and interactions
   Design system: design-system/spendly/MASTER.md (+ pages/app-shell.md)
   ========================================================================== */
(function () {
  'use strict';

  var esc = Charts.esc;
  var icon = Icons.icon;

  /* ------------------------------------------------------------------ tabs */
  /* `blurb` is the one line the first-run walkthrough reads out for the tab. */
  var TABS = [
    {
      id: 'home',
      label: 'Home',
      icon: 'home',
      title: 'Overview',
      blurb: 'Your month at a glance — what you have spent, what is left of the budget, and the newest entries.'
    },
    {
      id: 'transactions',
      label: 'Activity',
      icon: 'receipt',
      title: 'Transactions',
      blurb: 'Every income and expense row, filterable by type, category and date, and searchable across all months.'
    },
    {
      id: 'budgets',
      label: 'Budgets',
      icon: 'target',
      title: 'Budgets',
      blurb: 'Set a monthly ceiling plus a limit per category, and watch the progress bars change colour as you close in.'
    },
    {
      id: 'plan',
      label: 'Plan',
      icon: 'coins',
      title: 'Goals & recurring',
      blurb: 'Savings goals with contributions, and recurring rules that post rent, bills and salary for you.'
    },
    {
      id: 'reports',
      label: 'Reports',
      icon: 'pie',
      title: 'Reports',
      blurb: 'Charts and trends — category breakdown, month-over-month bars and a 30-day spending line.'
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: 'settings',
      title: 'Settings',
      blurb: 'Currency, theme, your name, backup and restore, and the storage engine details.'
    }
  ];

  var SORT_OPTIONS = [
    { id: 'date-desc', label: 'Newest first' },
    { id: 'date-asc', label: 'Oldest first' },
    { id: 'amount-desc', label: 'Highest amount' },
    { id: 'amount-asc', label: 'Lowest amount' }
  ];

  /* Goal styling choices. Names must exist in icons.js — no emoji, one family. */
  var GOAL_ICONS = ['target', 'shield', 'plane', 'laptop', 'home', 'car', 'gift', 'heart', 'book', 'coins', 'user', 'bell'];
  var GOAL_COLORS = ['#22c55e', '#06b6d4', '#8b5cf6', '#f97316', '#3b82f6', '#ec4899', '#f59e0b', '#14b8a6'];
  var CONTRIBUTE_QUICK = [500, 1000, 2500, 5000];

  var ui = {
    tab: 'home',
    month: Store.currentMonthKey(),
    q: '',
    type: 'all',
    category: 'all',
    sort: 'date-desc',
    /* FR-14: search every month, not just the one on screen. */
    allMonths: false
  };

  var sheet = null;
  var lastFocused = null;
  /* Handle on the form currently mounted in the sheet, so delegated clicks can
     update its live draft without re-reading the DOM or losing what was typed. */
  var activeForm = null;

  /* --------------------------------------------------------------- helpers */
  function $(sel, root) {
    return (root || document).querySelector(sel);
  }

  /* FR-26. One stepper, shared by every month-scoped screen (Home, Activity,
     Budgets, Reports) so "which month am I looking at" reads identically. */
  function monthStepper() {
    var label = Store.monthLabel(ui.month);
    var isCurrent = ui.month === Store.currentMonthKey();
    return (
      '<div class="row row--between card" style="padding:6px 8px">' +
      '<button type="button" class="icon-btn" data-action="month-prev" aria-label="Previous month">' +
      icon('chevronLeft', 20) + '</button>' +
      '<div style="text-align:center;min-width:0">' +
      '<div class="section__title" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(label) + '</div>' +
      '<div class="text-xs muted">' + (isCurrent ? 'This month' : 'Tap arrows to change') + '</div>' +
      '</div>' +
      '<button type="button" class="icon-btn" data-action="month-next" aria-label="Next month">' +
      icon('chevronRight', 20) + '</button>' +
      '</div>'
    );
  }

  /* Spending up is bad; income up is good. The arrow glyph and sign in the
     text carry the meaning so colour is never the only signal. */
  function deltaPill(current, previous, goodWhen) {
    if (!previous || previous <= 0) {
      return '<span class="delta delta--flat">No prior month</span>';
    }
    var change = ((current - previous) / previous) * 100;
    var up = change > 0.5;
    var down = change < -0.5;
    var cls = !up && !down ? 'delta--flat' : up ? 'delta--up' : 'delta--down';
    var glyph = !up && !down ? '' : up ? icon('arrowUpRight', 13) : icon('arrowDownRight', 13);
    var meaning = '';
    if (goodWhen === 'down') meaning = down ? ' · good' : up ? ' · watch it' : '';
    if (goodWhen === 'up') meaning = up ? ' · good' : down ? ' · down' : '';
    var sign = change > 0 ? '+' : '';
    return (
      '<span class="delta ' + cls + '">' + glyph + sign + change.toFixed(1) + '%' + esc(meaning) + '</span>'
    );
  }

  function badgeFor(state) {
    if (state === 'over') return '<span class="delta delta--up">' + icon('alert', 13) + 'Over budget</span>';
    if (state === 'warning') return '<span class="delta delta--flat" style="color:var(--color-warning)">' + icon('info', 13) + 'Near limit</span>';
    return '<span class="delta delta--down">' + icon('check', 13) + 'On track</span>';
  }

  /* Payment-method labels live in the data layer (Store.methodLabel), so the
     chip copy and the CSV export can never drift apart. */

  /* Lets cards animate in one after another without overwhelming the eye. */
  function stagger(container) {
    if (!container) return;
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    Array.prototype.slice.call(container.children).forEach(function (child, i) {
      child.style.animationDelay = Math.min(i * 45, 260) + 'ms';
    });
  }

  function countUp(node, value) {
    if (!node) return;
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      node.textContent = Store.money(value);
      return;
    }
    var start = performance.now();
    var duration = 620;
    function frame(now) {
      var p = Math.min(1, (now - start) / duration);
      var eased = 1 - Math.pow(1 - p, 3);
      node.textContent = Store.money(value * eased);
      if (p < 1) requestAnimationFrame(frame);
      else node.textContent = Store.money(value);
    }
    requestAnimationFrame(frame);
  }

  /* FR-27. Every list surface routes through here, so an empty screen always
     explains itself and offers the next step rather than showing nothing. */
  function emptyState(title, text, actionLabel, action) {
    return (
      '<div class="card"><div class="empty">' +
      '<div class="empty__icon">' + icon('inbox', 24) + '</div>' +
      '<p class="empty__title">' + esc(title) + '</p>' +
      '<p class="empty__text">' + esc(text) + '</p>' +
      (actionLabel ? '<button type="button" class="btn btn--secondary" data-action="' + action + '">' + esc(actionLabel) + '</button>' : '') +
      '</div></div>'
    );
  }

  /* Shared validation fragments for the goal and recurring sheets. Error keys
     match the form field ids, so the summary links can focus the right control. */
  function errorSummaryHtml(errors) {
    var keys = Object.keys(errors);
    if (!keys.length) return '';
    return (
      '<div class="error-summary" role="alert" tabindex="-1" id="error-summary">' +
      '<p class="error-summary__title">' + icon('alert', 18) + 'There is a problem</p>' +
      '<ul>' + keys.map(function (k) {
        return '<li><a href="#f-' + k + '" data-action="focus-field" data-field="' + k + '">' + esc(errors[k]) + '</a></li>';
      }).join('') + '</ul></div>'
    );
  }

  function fieldErrorHtml(name, errors) {
    if (!errors[name]) return '';
    return '<p class="field__error" id="e-' + name + '" role="alert">' + icon('alert', 14) + esc(errors[name]) + '</p>';
  }

  /* Reads a typed amount without letting punctuation or blanks through. */
  function readAmount(raw) {
    return Number(String(raw == null ? '' : raw).replace(/,/g, '').trim());
  }

  /* A recurring rule bills weekly or monthly; normalise both to a month so the
     plan screen can add them up in one column. */
  function monthlyEquivalent(rule) {
    var amount = Number(rule.amount) || 0;
    return rule.frequency === 'weekly' ? (amount * 52) / 12 : amount;
  }

  /* --------------------------------------------------------------- pieces */
  function txRow(t) {
    var c = Store.category(t.categoryId);
    var isIncome = t.type === 'income';
    return (
      '<button type="button" class="tx" data-action="tx-open" data-id="' + esc(t.id) + '" ' +
      'aria-label="' + esc((isIncome ? 'Income' : 'Expense') + ' ' + Store.money(t.amount) + ' for ' + (t.note || c.name) + ' on ' + Store.fullDayLabel(t.date) + '. Open to edit.') + '">' +
      '<span class="tx__icon" style="background:' + c.color + '22;color:' + c.color + '" aria-hidden="true">' +
      icon(c.icon, 20) + '</span>' +
      '<span class="tx__body">' +
      '<span class="tx__title">' + esc(t.note || c.name) + '</span>' +
      '<span class="tx__meta">' + esc(c.name) + ' · ' + esc(Store.methodLabel(t.method)) +
      (t.auto ? ' · <span class="tx__tag">Auto</span>' : '') + '</span>' +
      '</span>' +
      '<span class="tx__amount tnum' + (isIncome ? ' tx__amount--in' : '') + '">' +
      (isIncome ? '+' : '−') + esc(Store.money(t.amount)) +
      '</span>' +
      '</button>'
    );
  }

  function groupByDay(list) {
    var groups = [];
    var index = {};
    list.forEach(function (t) {
      if (!index[t.date]) {
        index[t.date] = { date: t.date, items: [] };
        groups.push(index[t.date]);
      }
      index[t.date].items.push(t);
    });
    return groups;
  }

  function txListBlock(list) {
    if (!list.length) {
      return emptyState(
        'Nothing here yet',
        'No transactions match the current filters for this month.',
        'Clear filters',
        'clear-filters'
      );
    }
    return groupByDay(list)
      .map(function (group) {
        var dayExpense = 0;
        var dayIncome = 0;
        group.items.forEach(function (t) {
          if (t.type === 'income') dayIncome += t.amount;
          else dayExpense += t.amount;
        });
        var meta = [];
        if (dayExpense > 0) meta.push('−' + Store.money(dayExpense));
        if (dayIncome > 0) meta.push('+' + Store.money(dayIncome));
        return (
          '<section class="card card--flush">' +
          '<header class="day-head"><span>' + esc(Store.dayLabel(group.date)) + '</span>' +
          '<span class="tnum">' + esc(meta.join('  ')) + '</span></header>' +
          '<div class="list">' + group.items.map(txRow).join('') + '</div>' +
          '</section>'
        );
      })
      .join('');
  }

  /* ------------------------------------------------------------ screen: home */
  function renderHome() {
    var key = ui.month;
    var totals = Store.monthTotals(key);
    var prev = Store.monthTotals(Store.shiftMonth(key, -1));
    var trend = Store.dailyTrend(key, 'expense');
    var cats = Store.categoryTotals(key, 'expense');
    var budgets = Store.budgetStatus(key);
    var overall = Store.getState().settings.monthlyBudget;
    var spentPct = overall > 0 ? Math.min(100, (totals.expense / overall) * 100) : 0;
    var overBudget = overall > 0 && totals.expense > overall;
    var barCls = overBudget ? 'progress__bar--over' : spentPct >= 80 ? 'progress__bar--warning' : '';
    var avgPerDay = trend.daysElapsed > 0 ? trend.total / trend.daysElapsed : 0;
    var daysLeft = Math.max(0, Store.daysInMonth(key) - trend.daysElapsed);
    var recent = Store.monthTransactions(key).slice(0, 5);
    var topCat = cats.rows[0];

    /* Savings goals get a compact strip here; the Plan tab holds the full set. */
    var goalsSummary = Store.goalsSummary();
    var goalStrip = '';
    if (goalsSummary.count) {
      var goalPct = goalsSummary.ratio * 100;
      goalStrip =
        '<section class="section">' +
        '<div class="section__head"><h2 class="section__title">Savings goals</h2>' +
        '<button type="button" class="section__action" data-action="go-plan">See all</button></div>' +
        '<div class="card">' +
        '<div class="row row--between" style="align-items:baseline">' +
        '<span class="text-sm muted">Saved across ' + goalsSummary.count + ' goal' + (goalsSummary.count === 1 ? '' : 's') + '</span>' +
        '<span class="text-sm tnum">' + esc(Store.money(goalsSummary.saved)) + ' / ' + esc(Store.money(goalsSummary.target)) + '</span>' +
        '</div>' +
        '<div class="progress" style="margin:10px 0 16px" role="img" aria-label="All goals: ' + goalPct.toFixed(0) + ' percent saved">' +
        '<div class="progress__bar" style="width:' + goalPct.toFixed(1) + '%"></div></div>' +
        '<div style="display:flex;flex-direction:column;gap:12px">' +
        Store.goals().slice(0, 2).map(function (g) {
          var p = Store.goalProgress(g);
          return '<div class="progress-row">' +
            '<div class="progress-row__meta">' +
            '<span class="progress-row__name">' + esc(g.name) + '</span>' +
            '<span class="progress-row__amount tnum">' + (p.ratio * 100).toFixed(0) + '% · ' + esc(Store.money(p.remaining)) + ' to go</span>' +
            '</div>' +
            '<div class="progress"><div class="progress__bar" style="width:' + (p.ratio * 100).toFixed(1) + '%;background:' + g.color + '"></div></div>' +
            '</div>';
        }).join('') +
        '</div></div></section>';
    }

    var alertBanner = '';
    if (overBudget) {
      alertBanner =
        '<div class="card" style="border-color:var(--color-negative);background:color-mix(in srgb, var(--color-negative) 12%, transparent)">' +
        '<div class="row" style="align-items:flex-start">' +
        '<span style="color:var(--color-negative)" aria-hidden="true">' + icon('alert', 20) + '</span>' +
        '<div class="grow"><p style="font-weight:600;font-size:14px">Monthly budget exceeded</p>' +
        '<p class="text-xs muted">You are ' + esc(Store.money(totals.expense - overall)) + ' over your ' +
        esc(Store.money(overall)) + ' budget. Adjust budgets or trim spending.</p></div>' +
        '<button type="button" class="btn btn--secondary btn--sm" data-action="go-budgets">Review</button>' +
        '</div></div>';
    } else if (spentPct >= 80) {
      alertBanner =
        '<div class="card" style="border-color:var(--color-warning)">' +
        '<div class="row" style="align-items:flex-start">' +
        '<span style="color:var(--color-warning)" aria-hidden="true">' + icon('info', 20) + '</span>' +
        '<div class="grow"><p style="font-weight:600;font-size:14px">Approaching your budget</p>' +
        '<p class="text-xs muted">' + spentPct.toFixed(0) + '% of the monthly budget is used with ' +
        daysLeft + ' day' + (daysLeft === 1 ? '' : 's') + ' left.</p></div>' +
        '</div></div>';
    }

    return (
      monthStepper() +
      alertBanner +
      '<section class="hero">' +
      '<p class="hero__label">Spent in ' + esc(Store.monthLabel(key)) + '</p>' +
      '<p class="hero__value tnum" id="hero-value">' + esc(Store.money(totals.expense)) + '</p>' +
      '<div style="position:relative;margin-top:8px">' + deltaPill(totals.expense, prev.expense, 'down') + '</div>' +
      '<dl class="hero__row">' +
      '<div class="hero__stat"><dt>Income</dt><dd class="tnum">' + esc(Store.money(totals.income)) + '</dd></div>' +
      '<div class="hero__stat"><dt>Net saved</dt><dd class="tnum">' + esc(Store.money(totals.net, { signed: true })) + '</dd></div>' +
      '<div class="hero__stat"><dt>Transactions</dt><dd class="tnum">' + totals.count + '</dd></div>' +
      '</dl>' +
      '</section>' +

      '<section class="card">' +
      '<div class="row row--between" style="align-items:baseline">' +
      '<span class="section__title">Monthly budget</span>' +
      '<button type="button" class="section__action" data-action="edit-overall-budget">Edit</button>' +
      '</div>' +
      '<div class="row row--between" style="margin:10px 0 8px;align-items:baseline">' +
      '<span class="tnum" style="font-size:20px;font-weight:700">' + esc(Store.money(totals.expense)) + '</span>' +
      '<span class="text-xs muted tnum">of ' + esc(Store.money(overall)) + '</span>' +
      '</div>' +
      '<div class="progress" role="img" aria-label="Budget used: ' + spentPct.toFixed(0) + ' percent">' +
      '<div class="progress__bar ' + barCls + '" style="width:' + spentPct.toFixed(1) + '%"></div>' +
      '</div>' +
      '<p class="text-xs muted" style="margin-top:8px">' +
      (overBudget
        ? 'Over by <strong class="tnum neg">' + esc(Store.money(totals.expense - overall)) + '</strong>'
        : '<strong class="tnum">' + esc(Store.money(overall - totals.expense)) + '</strong> left · ' +
          spentPct.toFixed(0) + '% used') +
      '</p>' +
      '</section>' +

      '<section class="stat-grid">' +
      '<article class="stat"><div class="stat__top"><span class="stat__icon" aria-hidden="true">' + icon('coins', 15) + '</span>Daily average</div>' +
      '<p class="stat__value tnum">' + esc(Store.money(avgPerDay)) + '</p>' +
      '<p class="text-xs muted">' + trend.daysElapsed + ' day' + (trend.daysElapsed === 1 ? '' : 's') + ' elapsed</p></article>' +
      '<article class="stat"><div class="stat__top"><span class="stat__icon" aria-hidden="true">' + icon('calendar', 15) + '</span>Days left</div>' +
      '<p class="stat__value tnum">' + daysLeft + '</p>' +
      '<p class="text-xs muted">in ' + esc(Store.monthLabel(key, 'short')) + '</p></article>' +
      '<article class="stat"><div class="stat__top"><span class="stat__icon" aria-hidden="true">' + icon('trendUp', 15) + '</span>Top category</div>' +
      '<p class="stat__value" style="font-size:16px">' + esc(topCat ? topCat.category.name : '—') + '</p>' +
      '<p class="text-xs muted tnum">' + (topCat ? esc(Store.money(topCat.total)) + ' · ' + (topCat.share * 100).toFixed(0) + '%' : 'No data yet') + '</p></article>' +
      '<article class="stat"><div class="stat__top"><span class="stat__icon" aria-hidden="true">' + icon('target', 15) + '</span>Budgets on track</div>' +
      '<p class="stat__value tnum">' + budgets.rows.filter(function (r) { return r.state === 'ok'; }).length + '/' + budgets.rows.length + '</p>' +
      '<p class="text-xs muted">categories</p></article>' +
      '</section>' +

      Charts.trendChart({
        points: trend.points,
        money: Store.money,
        daysElapsed: trend.daysElapsed,
        label: 'Daily spending trend'
      }) +

      Charts.donutChart({
        rows: cats.rows,
        total: cats.total,
        money: Store.money,
        label: 'Where it went'
      }) +

      goalStrip +

      '<section class="section">' +
      '<div class="section__head"><h2 class="section__title">Recent activity</h2>' +
      '<button type="button" class="section__action" data-action="go-transactions">See all</button></div>' +
      (recent.length
        ? '<div class="card card--flush"><div class="list">' + recent.map(txRow).join('') + '</div></div>'
        : '<div class="card"><div class="empty"><div class="empty__icon">' + icon('inbox', 24) + '</div>' +
          '<p class="empty__title">No transactions this month</p>' +
          '<p class="empty__text">Add your first expense to start tracking where the money goes.</p>' +
          '<button type="button" class="btn btn--primary" data-action="add-tx">Add an expense</button></div></div>') +
      '</section>'
    );
  }

  /* -------------------------------------------------- screen: transactions */
  function renderTransactions() {
    var key = ui.month;
    /* Scope switch (FR-14): the month on screen, or every month on record. */
    var list = ui.allMonths ? Store.searchAll(ui.q) : Store.search(key, ui.q);
    if (ui.type !== 'all') list = list.filter(function (t) { return t.type === ui.type; });
    if (ui.category !== 'all') list = list.filter(function (t) { return t.categoryId === ui.category; });

    list = list.slice().sort(function (a, b) {
      if (ui.sort === 'amount-desc') return b.amount - a.amount;
      if (ui.sort === 'amount-asc') return a.amount - b.amount;
      if (ui.sort === 'date-asc') return a.date < b.date ? -1 : 1;
      if (a.date === b.date) return a.id < b.id ? 1 : -1;
      return a.date < b.date ? 1 : -1;
    });

    var totals = Store.monthTotals(key);
    var scopeTotal = ui.allMonths ? Store.transactions().length : totals.count;
    var shownExpense = list.reduce(function (s, t) { return t.type === 'expense' ? s + t.amount : s; }, 0);
    var catOptions = [{ id: 'all', name: 'All categories' }].concat(Store.categories());
    var sortLabel = 'Newest first';
    SORT_OPTIONS.forEach(function (o) { if (o.id === ui.sort) sortLabel = o.label; });

    return (
      (ui.allMonths ? '' : monthStepper()) +

      '<div class="field">' +
      '<label class="sr-only" for="tx-search">Search transactions</label>' +
      '<div style="position:relative">' +
      '<span style="position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--color-muted-foreground);pointer-events:none" aria-hidden="true">' + icon('search', 18) + '</span>' +
      '<input class="input" id="tx-search" type="search" data-field="q" value="' + esc(ui.q) + '" ' +
      'placeholder="Search notes, categories or amounts" style="padding-left:44px" autocomplete="off">' +
      '</div></div>' +

      '<div class="row row--between card" style="padding:10px 14px">' +
      '<div class="grow" style="min-width:0">' +
      '<p class="text-sm">Search all months</p>' +
      '<p class="text-xs muted">' + (ui.allMonths ? 'Looking across your whole history' : 'Limited to ' + esc(Store.monthLabel(key))) + '</p>' +
      '</div>' +
      '<button type="button" class="switch" role="switch" aria-checked="' + (ui.allMonths ? 'true' : 'false') + '" ' +
      'data-action="search-scope" aria-label="Search all months">' +
      '<span class="switch__track" aria-hidden="true"><span class="switch__thumb"></span></span>' +
      '</button>' +
      '</div>' +

      '<div class="row wrap" style="gap:8px">' +
      '<div class="segmented" role="group" aria-label="Filter by type" style="flex:1;min-width:200px">' +
      ['all', 'expense', 'income'].map(function (t) {
        return '<button type="button" class="segmented__opt" data-action="tx-type" data-type="' + t + '" ' +
          'aria-pressed="' + (ui.type === t) + '">' + (t === 'all' ? 'All' : t === 'expense' ? 'Expenses' : 'Income') + '</button>';
      }).join('') +
      '</div>' +
      '</div>' +

      '<div class="row wrap" style="gap:8px;align-items:flex-end">' +
      '<div class="field grow" style="min-width:150px">' +
      '<label class="field__label" for="tx-cat">Category</label>' +
      '<select class="select" id="tx-cat" data-field="category">' +
      catOptions.map(function (c) {
        return '<option value="' + esc(c.id) + '"' + (ui.category === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>';
      }).join('') +
      '</select></div>' +
      '<div class="field grow" style="min-width:150px">' +
      '<label class="field__label" for="tx-sort">Sort by</label>' +
      '<select class="select" id="tx-sort" data-field="sort">' +
      SORT_OPTIONS.map(function (o) {
        return '<option value="' + esc(o.id) + '"' + (ui.sort === o.id ? ' selected' : '') + '>' + esc(o.label) + '</option>';
      }).join('') +
      '</select></div>' +
      '</div>' +

      '<div class="row row--between">' +
      '<p class="text-sm muted"><strong class="tnum">' + list.length + '</strong> of <strong class="tnum">' +
      scopeTotal + '</strong> transactions' + (ui.allMonths ? ' (all months)' : '') + '</p>' +
      '<p class="text-sm tnum">Total <strong>' + esc(Store.money(shownExpense)) + '</strong></p>' +
      '</div>' +

      '<p class="sr-only" role="status" aria-live="polite">' + list.length + ' transactions shown. Sorted by ' + esc(sortLabel) + '.</p>' +

      txListBlock(list)
    );
  }

  /* ------------------------------------------------------- screen: budgets */
  function renderBudgets() {
    var key = ui.month;
    var status = Store.budgetStatus(key);
    var overall = Store.getState().settings.monthlyBudget;
    var totals = Store.monthTotals(key);
    var overallPct = overall > 0 ? Math.min(100, (totals.expense / overall) * 100) : 0;
    var unbudgeted = Store.categories('expense').filter(function (c) {
      return !Store.budgets()[c.id];
    });

    return (
      monthStepper() +

      '<section class="card">' +
      '<div class="row row--between" style="align-items:baseline">' +
      '<span class="section__title">Overall monthly budget</span>' +
      '<button type="button" class="section__action" data-action="edit-overall-budget">Edit</button>' +
      '</div>' +
      '<div class="row row--between" style="margin:10px 0 8px;align-items:baseline">' +
      '<span class="tnum" style="font-size:22px;font-weight:700">' + esc(Store.money(overall)) + '</span>' +
      '<span class="text-xs muted tnum">' + overallPct.toFixed(0) + '% used</span>' +
      '</div>' +
      '<div class="progress" role="img" aria-label="Overall budget used: ' + overallPct.toFixed(0) + ' percent">' +
      '<div class="progress__bar ' + (overallPct > 100 ? 'progress__bar--over' : overallPct >= 80 ? 'progress__bar--warning' : '') +
      '" style="width:' + overallPct.toFixed(1) + '%"></div></div>' +
      '<p class="text-xs muted" style="margin-top:8px">Spent <strong class="tnum">' + esc(Store.money(totals.expense)) +
      '</strong> of ' + esc(Store.money(overall)) + ' this month.</p>' +
      '</section>' +

      '<section class="card">' +
      '<div class="row row--between" style="align-items:baseline;margin-bottom:12px">' +
      '<span class="section__title">Category budgets</span>' +
      '<span class="text-xs muted tnum">' + esc(Store.money(status.totalSpent)) + ' / ' + esc(Store.money(status.totalBudget)) + '</span>' +
      '</div>' +
      (status.rows.length
        ? '<div style="display:flex;flex-direction:column;gap:16px">' +
          status.rows.map(function (r) {
            var pct = Math.min(100, r.ratio * 100);
            var cls = r.state === 'over' ? 'progress__bar--over' : r.state === 'warning' ? 'progress__bar--warning' : '';
            return (
              '<button type="button" class="progress-row" data-action="budget-edit" data-id="' + esc(r.category.id) + '" ' +
              'style="background:none;border:0;padding:0;text-align:left;cursor:pointer;width:100%;gap:8px" ' +
              'aria-label="Edit budget for ' + esc(r.category.name) + '. Spent ' + esc(Store.money(r.spent)) + ' of ' + esc(Store.money(r.budget)) + '.">' +
              '<span class="progress-row__meta">' +
              '<span class="progress-row__name row" style="gap:8px">' +
              '<span class="tx__icon" style="width:26px;height:26px;border-radius:8px;background:' + r.category.color + '22;color:' + r.category.color + '" aria-hidden="true">' + icon(r.category.icon, 15) + '</span>' +
              esc(r.category.name) + '</span>' +
              '<span class="progress-row__amount tnum">' + esc(Store.money(r.spent)) + ' / ' + esc(Store.money(r.budget)) + '</span>' +
              '</span>' +
              '<span class="progress" style="display:block">' +
              '<span class="progress__bar ' + cls + '" style="display:block;width:' + pct.toFixed(1) + '%"></span></span>' +
              '<span class="row row--between" style="width:100%">' + badgeFor(r.state) +
              '<span class="text-xs muted tnum">' + (r.remaining >= 0 ? esc(Store.money(r.remaining)) + ' left' : esc(Store.money(-r.remaining)) + ' over') + '</span>' +
              '</span>' +
              '</button>'
            );
          }).join('') +
          '</div>'
        : '<div class="empty"><div class="empty__icon">' + icon('target', 24) + '</div>' +
          '<p class="empty__title">No category budgets yet</p>' +
          '<p class="empty__text">Set a monthly limit for the categories you want to keep an eye on.</p></div>') +
      '</section>' +

      (unbudgeted.length
        ? '<section class="card">' +
          '<p class="section__title" style="margin-bottom:10px">Add a budget</p>' +
          '<div class="chips">' +
          unbudgeted.map(function (c) {
            return '<button type="button" class="chip" data-action="budget-edit" data-id="' + esc(c.id) + '">' +
              '<span class="chip__dot" style="background:' + c.color + '" aria-hidden="true"></span>' + esc(c.name) + '</button>';
          }).join('') +
          '</div></section>'
        : '')
    );
  }

  /* ------------------------------------------------------- screen: reports */
  function renderReports() {
    var key = ui.month;
    var series = Store.monthlySeries(6, key);
    var totals = Store.monthTotals(key);
    var prev = Store.monthTotals(Store.shiftMonth(key, -1));
    var cats = Store.categoryTotals(key, 'expense');
    var trend = Store.dailyTrend(key, 'expense');
    var notes = Store.topNotes(key, 'expense', 5);
    var savingsRate = totals.income > 0 ? ((totals.income - totals.expense) / totals.income) * 100 : 0;
    var avgPerDay = trend.daysElapsed > 0 ? trend.total / trend.daysElapsed : 0;
    var biggest = Store.monthTransactions(key, 'expense').reduce(function (m, t) {
      return !m || t.amount > m.amount ? t : m;
    }, null);
    var sixMonthExpense = series.reduce(function (s, x) { return s + x.expense; }, 0);

    return (
      monthStepper() +

      '<section class="stat-grid">' +
      '<article class="stat"><div class="stat__top"><span class="stat__icon" aria-hidden="true">' + icon('wallet', 15) + '</span>Savings rate</div>' +
      '<p class="stat__value tnum">' + savingsRate.toFixed(0) + '%</p>' +
      '<p class="text-xs muted">income kept this month</p></article>' +
      '<article class="stat"><div class="stat__top"><span class="stat__icon" aria-hidden="true">' + icon('coins', 15) + '</span>Daily average</div>' +
      '<p class="stat__value tnum">' + esc(Store.money(avgPerDay)) + '</p>' +
      '<p class="text-xs muted">across ' + trend.daysElapsed + ' days</p></article>' +
      '<article class="stat"><div class="stat__top"><span class="stat__icon" aria-hidden="true">' + icon('presentation', 15) + '</span>6-month spend</div>' +
      '<p class="stat__value tnum">' + esc(Store.money(sixMonthExpense, { zeroDecimals: true })) + '</p>' +
      '<p class="text-xs muted">total expenses</p></article>' +
      '<article class="stat"><div class="stat__top"><span class="stat__icon" aria-hidden="true">' + icon('trendUp', 15) + '</span>vs last month</div>' +
      '<p class="stat__value tnum">' + (prev.expense > 0 ? (((totals.expense - prev.expense) / prev.expense) * 100).toFixed(0) + '%' : '—') + '</p>' +
      '<p class="text-xs muted">change in spending</p></article>' +
      '</section>' +

      Charts.monthlyBars({
        series: series,
        money: Store.money,
        label: 'Expenses vs income, last 6 months'
      }) +

      Charts.categoryBars({
        rows: cats.rows.map(function (r) {
          r.count = Store.monthTransactions(key, 'expense').filter(function (t) { return t.categoryId === r.category.id; }).length;
          return r;
        }),
        money: Store.money,
        label: 'Spending by category'
      }) +

      '<section class="card">' +
      '<p class="section__title" style="margin-bottom:10px">Largest single expense</p>' +
      (biggest
        ? '<div class="row" style="gap:12px">' +
          '<span class="tx__icon" style="background:' + Store.category(biggest.categoryId).color + '22;color:' + Store.category(biggest.categoryId).color + '" aria-hidden="true">' + icon(Store.category(biggest.categoryId).icon, 20) + '</span>' +
          '<div class="grow"><p style="font-weight:600">' + esc(biggest.note || Store.category(biggest.categoryId).name) + '</p>' +
          '<p class="text-xs muted">' + esc(Store.fullDayLabel(biggest.date)) + ' · ' + esc(Store.category(biggest.categoryId).name) + '</p></div>' +
          '<span class="tnum" style="font-weight:700;font-size:17px">' + esc(Store.money(biggest.amount)) + '</span>' +
          '</div>'
        : '<p class="text-sm muted">No expenses recorded this month.</p>') +
      '</section>' +

      '<section class="card">' +
      '<p class="section__title" style="margin-bottom:10px">Top merchants and notes</p>' +
      (notes.length
        ? '<div style="display:flex;flex-direction:column;gap:12px">' +
          notes.map(function (n) {
            return '<div class="progress-row">' +
              '<div class="progress-row__meta">' +
              '<span class="progress-row__name">' + esc(n.label) + '</span>' +
              '<span class="progress-row__amount tnum">' + esc(Store.money(n.total)) + ' · ' + n.count + '&times;</span>' +
              '</div></div>';
          }).join('') +
          '</div>'
        : '<p class="text-sm muted">No notes captured yet.</p>') +
      '</section>'
    );
  }

  /* --------------------------------------------------------- screen: plan */
  function goalCard(goal) {
    var p = Store.goalProgress(goal);
    var pct = p.ratio * 100;
    var when = goal.deadline
      ? '<span class="goal__when">' + icon('calendar', 13) + ' ' + esc(Store.dateLabel(goal.deadline)) + ' · ' + esc(Store.relativeDays(goal.deadline)) + '</span>'
      : '<span class="goal__when">No target date</span>';
    return (
      '<article class="card goal">' +
      '<div class="row row--between" style="align-items:flex-start">' +
      '<div class="row grow" style="gap:10px;min-width:0">' +
      '<span class="goal__icon" style="background:' + goal.color + '22;color:' + goal.color + '" aria-hidden="true">' + icon(goal.icon, 20) + '</span>' +
      '<div class="grow" style="min-width:0">' +
      '<p class="goal__name">' + esc(goal.name) + '</p>' +
      when +
      '</div>' +
      '</div>' +
      (p.complete ? '<span class="delta delta--down">' + icon('check', 13) + 'Reached</span>' : '') +
      '</div>' +
      '<div class="progress" style="margin:12px 0 8px" role="img" aria-label="' + esc(goal.name) + ': ' + pct.toFixed(0) + ' percent saved">' +
      '<div class="progress__bar" style="width:' + pct.toFixed(1) + '%;background:' + goal.color + '"></div>' +
      '</div>' +
      '<div class="row row--between">' +
      '<span class="text-xs muted tnum">' + esc(Store.money(goal.saved)) + ' of ' + esc(Store.money(goal.target)) + '</span>' +
      '<span class="text-xs tnum">' + pct.toFixed(0) + '%</span>' +
      '</div>' +
      '<div class="row" style="gap:8px;margin-top:12px">' +
      '<button type="button" class="btn btn--secondary btn--sm grow" data-action="goal-contribute" data-id="' + esc(goal.id) + '">' +
      icon('plus', 15) + 'Add money</button>' +
      '<button type="button" class="icon-btn" data-action="goal-edit" data-id="' + esc(goal.id) + '" ' +
      'aria-label="Edit goal ' + esc(goal.name) + '">' + icon('pencil', 18) + '</button>' +
      '</div>' +
      '</article>'
    );
  }

  function recurringRow(rule) {
    var c = Store.category(rule.categoryId);
    var isIncome = rule.type === 'income';
    var overdue = rule.active && rule.nextDate <= Store.today();
    var amountText = (isIncome ? '+' : '−') + Store.money(rule.amount);
    return (
      '<div class="tx rec">' +
      '<span class="tx__icon" style="background:' + c.color + '22;color:' + c.color + '" aria-hidden="true">' + icon(c.icon, 20) + '</span>' +
      '<span class="tx__body">' +
      '<span class="tx__title">' + esc(rule.note || c.name) + '</span>' +
      '<span class="tx__meta">' +
      esc(amountText) + ' · ' + (rule.frequency === 'weekly' ? 'Weekly' : 'Monthly') +
      (rule.active
        ? ' · <span' + (overdue ? ' class="neg"' : '') + '>next ' + esc(Store.dateLabel(rule.nextDate)) + ' (' + esc(Store.relativeDays(rule.nextDate)) + ')</span>'
        : ' · <span class="muted">paused</span>') +
      '</span>' +
      '</span>' +
      '<button type="button" class="switch" role="switch" aria-checked="' + (rule.active ? 'true' : 'false') + '" ' +
      'data-action="rec-toggle" data-id="' + esc(rule.id) + '" ' +
      'aria-label="' + (rule.active ? 'Pause' : 'Resume') + ' ' + esc(rule.note || c.name) + '">' +
      '<span class="switch__track" aria-hidden="true"><span class="switch__thumb"></span></span>' +
      '</button>' +
      '<button type="button" class="icon-btn" data-action="rec-edit" data-id="' + esc(rule.id) + '" ' +
      'aria-label="Edit ' + esc(rule.note || c.name) + '">' + icon('pencil', 18) + '</button>' +
      '</div>'
    );
  }

  function renderPlan() {
    var goals = Store.goals();
    var summary = Store.goalsSummary();
    var rules = Store.recurring().slice().sort(function (a, b) {
      if (a.active !== b.active) return a.active ? -1 : 1;
      return a.nextDate < b.nextDate ? -1 : 1;
    });
    var due = Store.dueRecurring();
    var monthlyOut = rules.reduce(function (s, r) {
      return r.active && r.type !== 'income' ? s + monthlyEquivalent(r) : s;
    }, 0);
    var monthlyIn = rules.reduce(function (s, r) {
      return r.active && r.type === 'income' ? s + monthlyEquivalent(r) : s;
    }, 0);

    return (
      '<section class="stat-grid">' +
      '<article class="stat"><div class="stat__top"><span class="stat__icon" aria-hidden="true">' + icon('target', 15) + '</span>Goals</div>' +
      '<p class="stat__value tnum">' + summary.count + '</p>' +
      '<p class="text-xs muted">' + (summary.complete ? summary.complete + ' reached' : 'in progress') + '</p></article>' +
      '<article class="stat"><div class="stat__top"><span class="stat__icon" aria-hidden="true">' + icon('coins', 15) + '</span>Set aside</div>' +
      '<p class="stat__value tnum">' + esc(Store.moneyCompact(summary.saved)) + '</p>' +
      '<p class="text-xs muted tnum">of ' + esc(Store.moneyCompact(summary.target)) + ' target</p></article>' +
      '<article class="stat"><div class="stat__top"><span class="stat__icon" aria-hidden="true">' + icon('receipt', 15) + '</span>Recurring out</div>' +
      '<p class="stat__value tnum">' + esc(Store.moneyCompact(monthlyOut)) + '</p>' +
      '<p class="text-xs muted">per month</p></article>' +
      '<article class="stat"><div class="stat__top"><span class="stat__icon" aria-hidden="true">' + icon('bell', 15) + '</span>Due now</div>' +
      '<p class="stat__value tnum">' + due.length + '</p>' +
      '<p class="text-xs muted">' + (due.length ? 'ready to post' : 'all caught up') + '</p></article>' +
      '</section>' +

      '<section class="section">' +
      '<div class="section__head"><h2 class="section__title">Savings goals</h2>' +
      '<button type="button" class="section__action" data-action="goal-add">' + icon('plus', 15) + 'New goal</button></div>' +
      (goals.length
        ? '<div style="display:flex;flex-direction:column;gap:12px">' + goals.map(goalCard).join('') + '</div>'
        : '<div class="card"><div class="empty"><div class="empty__icon">' + icon('target', 24) + '</div>' +
          '<p class="empty__title">No savings goals yet</p>' +
          '<p class="empty__text">Track what you are putting money aside for — a trip, a laptop, an emergency fund.</p>' +
          '<button type="button" class="btn btn--primary" data-action="goal-add">Create a goal</button></div></div>') +
      '</section>' +

      '<section class="card card--flush">' +
      '<header class="day-head">' +
      '<span>Recurring &amp; bills</span>' +
      '<span class="tnum">' + esc(Store.money(monthlyIn)) + ' in / ' + esc(Store.money(monthlyOut)) + ' out</span>' +
      '</header>' +
      (rules.length
        ? '<div class="list">' + rules.map(recurringRow).join('') + '</div>'
        : '<div class="empty"><div class="empty__icon">' + icon('calendar', 24) + '</div>' +
          '<p class="empty__title">No recurring rules</p>' +
          '<p class="empty__text">Add rent, salary or a subscription and Spendly posts it for you every month.</p></div>') +
      '<div class="card__pad row wrap" style="gap:8px;border-top:1px solid var(--color-border)">' +
      '<button type="button" class="btn btn--secondary btn--sm" data-action="rec-add">' + icon('plus', 16) + 'Add rule</button>' +
      (due.length
        ? '<button type="button" class="btn btn--primary btn--sm" data-action="rec-post-due">' +
          icon('download', 16) + 'Post ' + due.length + ' due</button>'
        : '') +
      '</div>' +
      '</section>' +

      '<p class="text-xs muted">Recurring rules post automatically whenever Spendly starts, so a rule never quietly falls behind.</p>'
    );
  }

  /* ------------------------------------------------------ screen: settings */
  function renderSettings() {
    var s = Store.getState().settings;
    var theme = s.theme === 'light' ? 'light' : 'dark';
    var txCount = Store.transactions().length;
    var catCount = Store.categories().length;
    var goalCount = Store.goals().length;
    var recCount = Store.recurring().length;
    var sch = Store.schema();
    var engineLabel = sch.engine === 'IndexedDB' ? 'IndexedDB (browser database)' : 'localStorage (fallback)';

    return (
      '<section class="card">' +
      '<p class="section__title" style="margin-bottom:12px">Profile</p>' +
      '<div class="field">' +
      '<label class="field__label" for="set-name">Your name (shown in the greeting)</label>' +
      '<input class="input" id="set-name" type="text" data-field="userName" value="' + esc(s.userName || '') + '" placeholder="Optional" maxlength="24" autocomplete="given-name">' +
      '</div>' +
      '</section>' +

      '<section class="card">' +
      '<p class="section__title" style="margin-bottom:12px">Money</p>' +
      '<div class="field" style="margin-bottom:12px">' +
      '<label class="field__label" for="set-currency">Currency</label>' +
      '<select class="select" id="set-currency" data-field="currency">' +
      Store.CURRENCIES.map(function (c) {
        return '<option value="' + esc(c.code) + '"' + (s.currency === c.code ? ' selected' : '') + '>' +
          esc(c.code + '  ' + c.symbol) + '</option>';
      }).join('') +
      '</select>' +
      '<span class="field__hint">Sample: ' + esc(Store.money(1234.5)) + '</span>' +
      '</div>' +
      '<div class="field">' +
      '<label class="field__label" for="set-budget">Monthly budget</label>' +
      '<input class="input tnum" id="set-budget" type="number" inputmode="decimal" min="0" step="10" data-field="monthlyBudget" value="' + esc(String(s.monthlyBudget)) + '">' +
      '</div>' +
      '</section>' +

      '<section class="card">' +
      '<p class="section__title" style="margin-bottom:12px">Appearance</p>' +
      '<div class="segmented" role="group" aria-label="Colour theme">' +
      '<button type="button" class="segmented__opt row" style="justify-content:center;gap:6px" data-action="theme" data-theme="dark" aria-pressed="' + (theme === 'dark') + '">' +
      icon('moon', 16) + 'Dark</button>' +
      '<button type="button" class="segmented__opt row" style="justify-content:center;gap:6px" data-action="theme" data-theme="light" aria-pressed="' + (theme === 'light') + '">' +
      icon('sun', 16) + 'Light</button>' +
      '</div>' +
      '<p class="field__hint" style="margin-top:8px">Both themes are contrast-checked against the 4.5:1 text threshold.</p>' +
      '</section>' +

      '<section class="card">' +
      '<p class="section__title" style="margin-bottom:6px">Your data</p>' +
      '<p class="text-xs muted" style="margin-bottom:12px">Stored only in this browser (' + txCount + ' transactions, ' + catCount + ' categories, ' +
      goalCount + ' goals, ' + recCount + ' recurring rules). Back it up before clearing your browser data.</p>' +
      '<div class="row wrap" style="gap:8px">' +
      '<button type="button" class="btn btn--secondary btn--sm" data-action="export">' + icon('download', 16) + 'Export JSON</button>' +
      '<button type="button" class="btn btn--secondary btn--sm" data-action="export-csv">' + icon('download', 16) + 'Export CSV</button>' +
      '<button type="button" class="btn btn--secondary btn--sm" data-action="import">' + icon('upload', 16) + 'Import JSON</button>' +
      '<button type="button" class="btn btn--secondary btn--sm" data-action="sample">' + icon('sparkle', 16) + 'Load sample data</button>' +
      '<button type="button" class="btn btn--danger btn--sm" data-action="reset">' + icon('trash', 16) + 'Clear all data</button>' +
      '</div>' +
      '<input type="file" id="import-file" accept="application/json,.json" class="sr-only" tabindex="-1" aria-hidden="true">' +
      '</section>' +

      '<section class="card">' +
      '<p class="section__title" style="margin-bottom:6px">Introduction</p>' +
      '<p class="text-xs muted" style="margin-bottom:12px">The walkthrough explains what each of the six tabs is for. It runs on the first launch only, but you can replay it whenever you like.</p>' +
      '<button type="button" class="btn btn--secondary btn--sm" data-action="tour-replay">' + icon('sparkle', 16) + 'Replay the walkthrough</button>' +
      '</section>' +

      '<section class="card">' +
      '<p class="section__title" style="margin-bottom:6px">Storage engine</p>' +
      '<p class="text-xs muted" style="margin-bottom:12px">Transactions, budgets, goals and recurring rules live in a browser database. A localStorage mirror keeps the pre-paint theme in sync and covers browsers where IndexedDB is blocked.</p>' +
      '<dl class="kv">' +
      '<div class="kv__row"><dt>Engine</dt><dd>' + esc(engineLabel) + '</dd></div>' +
      '<div class="kv__row"><dt>Database</dt><dd class="break-any">' + esc(sch.name) + '</dd></div>' +
      '<div class="kv__row"><dt>Schema version</dt><dd class="tnum">' + esc(String(sch.version)) + '</dd></div>' +
      '<div class="kv__row"><dt>Object stores</dt><dd>' + esc(sch.stores.join(', ')) + '</dd></div>' +
      '</dl>' +
      '<div class="row wrap" style="gap:8px;margin-top:12px">' +
      '<button type="button" class="btn btn--secondary btn--sm" data-action="db-flush">' + icon('check', 16) + 'Write now</button>' +
      '</div>' +
      '</section>' +

      '<section class="card">' +
      '<p class="section__title" style="margin-bottom:8px">About this design</p>' +
      '<p class="text-xs muted" style="margin-bottom:8px">Built with the <strong>ui-ux-pro-max</strong> design system: Glassmorphism on a trust-blue + profit-green dark palette, Financial Dashboard chart rules and hand-rolled SVG charts.</p>' +
      '<ul class="text-xs muted" style="display:flex;flex-direction:column;gap:4px;padding-left:18px;list-style:disc">' +
      '<li>Typeface: IBM Plex Sans (tabular numerals for money)</li>' +
      '<li>Touch targets: all controls are at least 44&times;44px</li>' +
      '<li>Reduced motion respected; charts ship data-table fallbacks</li>' +
      '</ul>' +
      '</section>'
    );
  }

  var SCREENS = {
    home: renderHome,
    transactions: renderTransactions,
    budgets: renderBudgets,
    plan: renderPlan,
    reports: renderReports,
    settings: renderSettings
  };

  /* -------------------------------------------------------------- chrome */
  /* Open on this month. If nothing has been spent yet this month (which is
     every 1st of the month, and the state a brand-new user starts in), the
     most recent month that does have spending is a far more useful landing
     view — the month stepper is right there to move forward again. */
  function defaultMonth() {
    var now = Store.currentMonthKey();
    if (Store.monthTotals(now).expense > 0) return now;
    var withSpend = Store.availableMonths().filter(function (k) {
      return Store.monthTotals(k).expense > 0;
    });
    return withSpend.length ? withSpend[0] : now;
  }

  function tabMeta(id) {
    for (var i = 0; i < TABS.length; i++) if (TABS[i].id === id) return TABS[i];
    return TABS[0];
  }

  function renderAppBar() {
    var meta = tabMeta(ui.tab);
    var name = Store.getState().settings.userName;
    var eyebrow = ui.tab === 'home' && name ? 'Hi, ' + name : 'Spendly';
    var theme = Store.getState().settings.theme === 'light' ? 'light' : 'dark';
    return (
      '<div class="brand">' +
      '<span class="brand__mark" aria-hidden="true">' + icon('wallet', 19) + '</span>' +
      '</div>' +
      '<div class="app-bar__titles">' +
      '<p class="app-bar__eyebrow">' + esc(eyebrow) + '</p>' +
      '<h1 id="screen-title">' + esc(meta.title) + '</h1>' +
      '</div>' +
      '<button type="button" class="icon-btn" data-action="theme" data-theme="' + (theme === 'light' ? 'dark' : 'light') + '" ' +
      'aria-label="Switch to ' + (theme === 'light' ? 'dark' : 'light') + ' theme">' +
      icon(theme === 'light' ? 'moon' : 'sun', 20) +
      '</button>'
    );
  }

  function renderTabBar() {
    return TABS.map(function (t) {
      var current = ui.tab === t.id;
      return (
        '<button type="button" class="tab" data-action="tab" data-tab="' + t.id + '" ' +
        'aria-current="' + (current ? 'page' : 'false') + '">' +
        '<span class="tab__icon" aria-hidden="true">' + icon(t.icon, 22) + '</span>' +
        '<span>' + esc(t.label) + '</span>' +
        '</button>'
      );
    }).join('');
  }

  /* ---------------------------------------------------------------- render */
  function render(options) {
    options = options || {};
    $('#appbar').innerHTML = renderAppBar();
    $('#tabbar').innerHTML = renderTabBar();

    var screen = $('#screen');
    var scrollTop = options.keepScroll ? screen.scrollTop : 0;
    var html = (SCREENS[ui.tab] || renderHome)();
    screen.innerHTML = html;
    stagger(screen);
    screen.scrollTop = scrollTop;

    if (ui.tab === 'home') {
      countUp($('#hero-value'), Store.monthTotals(ui.month).expense);
    }

    /* Live search should not steal focus on the transactions screen. */
    if (options.focusSearch) {
      var input = $('#tx-search');
      if (input) input.focus();
    }
  }

  /* ------------------------------------------------------------- toast */
  function toast(opts) {
    var root = $('#toasts');
    var node = document.createElement('div');
    node.className = 'toast';
    node.setAttribute('role', 'status');
    node.innerHTML =
      '<span aria-hidden="true" style="color:var(--color-accent)">' + icon('check', 18) + '</span>' +
      '<span class="toast__text">' + esc(opts.message) + '</span>';
    if (opts.actionLabel) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast__action';
      btn.textContent = opts.actionLabel;
      btn.addEventListener('click', function () {
        if (opts.onAction) opts.onAction();
        dismiss();
      });
      node.appendChild(btn);
    }
    root.appendChild(node);

    var timer = setTimeout(dismiss, opts.duration || 4200);

    function dismiss() {
      clearTimeout(timer);
      if (node.parentNode) node.parentNode.removeChild(node);
    }
    return dismiss;
  }

  /* -------------------------------------------------------------- sheet */
  function closeSheet() {
    if (!sheet) return;
    var root = $('#sheet-root');
    root.innerHTML = '';
    document.removeEventListener('keydown', sheetOnKeydown, true);
    if (lastFocused && lastFocused.focus) lastFocused.focus();
    sheet = null;
    lastFocused = null;
    activeForm = null;
  }

  function sheetOnKeydown(event) {
    if (!sheet) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSheet();
      return;
    }
    if (event.key !== 'Tab') return;
    var focusables = sheet.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    if (!focusables.length) return;
    var first = focusables[0];
    var last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function openSheet(opts) {
    /* Kept across in-place repaints, so focus returns to whatever opened the
       sheet rather than to a control the repaint just replaced. */
    if (!lastFocused) lastFocused = document.activeElement;
    var root = $('#sheet-root');
    root.innerHTML =
      '<div class="scrim" data-action="sheet-dismiss"></div>' +
      '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">' +
      '<div class="sheet__grip" aria-hidden="true"></div>' +
      '<header class="sheet__head">' +
      '<h2 class="sheet__title" id="sheet-title">' + esc(opts.title) + '</h2>' +
      '<button type="button" class="icon-btn" data-action="sheet-dismiss" aria-label="Close">' + icon('close', 20) + '</button>' +
      '</header>' +
      '<div class="sheet__body" id="sheet-body">' + opts.body + '</div>' +
      '<footer class="sheet__foot" id="sheet-foot">' + (opts.footer || '') + '</footer>' +
      '</div>';
    sheet = $('.sheet');
    document.addEventListener('keydown', sheetOnKeydown, true);
    var body = $('#sheet-body');
    if (body) body.scrollTop = 0;
    if (opts.onMount) opts.onMount(sheet);
    var autofocus = opts.autofocus && sheet.querySelector(opts.autofocus);
    if (autofocus) autofocus.focus();
  }

  function confirmDialog(opts) {
    openSheet({
      title: opts.title,
      body: '<p class="text-sm">' + esc(opts.message) + '</p>' +
        (opts.detail ? '<p class="text-xs muted">' + esc(opts.detail) + '</p>' : ''),
      footer:
        '<button type="button" class="btn btn--secondary" data-action="sheet-dismiss">Cancel</button>' +
        '<button type="button" class="btn ' + (opts.danger ? 'btn--danger' : 'btn--primary') + '" id="confirm-ok">' +
        esc(opts.confirmLabel || 'Confirm') + '</button>',
      onMount: function () {
        var ok = $('#confirm-ok');
        if (ok) ok.addEventListener('click', function () { closeSheet(); opts.onConfirm(); });
      }
    });
  }

  /* ------------------------------------------------- first-run walkthrough */
  /* FR-25. Opens once on a fresh install and is replayable from Settings. The
     content is derived from TABS, so the walkthrough can never drift from the
     tab bar it describes. */
  var TOUR_INTRO = {
    icon: 'sparkle',
    eyebrow: 'Welcome',
    title: 'Meet Spendly',
    text: 'Six tabs do the work. This short walkthrough points at each one in turn — it takes a few seconds, and you can replay it from Settings whenever you like.'
  };

  var tour = null;
  var tourReturn = null;

  function tourSteps() {
    return [TOUR_INTRO].concat(
      TABS.map(function (t) {
        return { icon: t.icon, eyebrow: t.label + ' tab', title: t.title, text: t.blurb, tabId: t.id };
      })
    );
  }

  function renderTour() {
    var steps = tourSteps();
    var i = Math.max(0, Math.min(tour.step, steps.length - 1));
    var step = steps[i];
    var last = i === steps.length - 1;

    /* A restatement of the real tab bar, so each step can point at its target. */
    var strip =
      '<div class="tour__tabs" role="group" aria-label="The six Spendly tabs">' +
      TABS.map(function (t) {
        var on = step.tabId === t.id;
        return (
          '<button type="button" class="tour__tab" data-action="tour-go" data-tab="' + esc(t.id) + '" ' +
          'aria-current="' + (on ? 'true' : 'false') + '">' +
          '<span class="tour__tab-icon" aria-hidden="true">' + icon(t.icon, 20) + '</span>' +
          '<span>' + esc(t.label) + '</span>' +
          '</button>'
        );
      }).join('') +
      '</div>';

    var dots =
      '<div class="tour__dots" aria-hidden="true">' +
      steps.map(function (s, n) {
        return '<span class="tour__dot"' + (n === i ? ' data-current="true"' : '') + '></span>';
      }).join('') +
      '</div>';

    return (
      '<div class="tour" id="tour">' +
      '<div class="tour__panel" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text">' +
      '<p class="tour__eyebrow">' + esc(step.eyebrow) + ' &middot; step ' + (i + 1) + ' of ' + steps.length + '</p>' +
      strip +
      '<div class="tour__body">' +
      '<span class="tour__badge" aria-hidden="true">' + icon(step.icon, 24) + '</span>' +
      '<div>' +
      '<h2 class="tour__title" id="tour-title" tabindex="-1">' + esc(step.title) + '</h2>' +
      '<p class="tour__text" id="tour-text">' + esc(step.text) + '</p>' +
      '</div>' +
      '</div>' +
      dots +
      '<div class="tour__foot">' +
      '<button type="button" class="btn btn--ghost" data-action="tour-skip">Skip</button>' +
      '<div class="row" style="gap:8px">' +
      (i > 0
        ? '<button type="button" class="btn btn--secondary" data-action="tour-prev">' +
          icon('chevronLeft', 16) + 'Back</button>'
        : '') +
      '<button type="button" class="btn btn--primary" data-action="tour-next">' +
      (last ? 'Start tracking' : 'Next' + icon('chevronRight', 16)) +
      '</button>' +
      '</div>' +
      '</div>' +
      '<p class="tour__hint">Arrow keys move between steps, Esc skips. Replay it any time from Settings.</p>' +
      '</div>' +
      '</div>'
    );
  }

  function paintTour() {
    $('#tour-root').innerHTML = renderTour();
    /* Move focus to the step heading: it announces the new step and keeps Tab
       order inside the dialog instead of back at the top of the document. */
    var title = $('#tour-title');
    if (title) title.focus();
  }

  function openTour() {
    if (tour) return;
    closeSheet();
    tourReturn = document.activeElement;
    tour = { step: 0 };
    document.addEventListener('keydown', tourOnKeydown, true);
    paintTour();
  }

  function closeTour() {
    if (!tour) return;
    tour = null;
    $('#tour-root').innerHTML = '';
    document.removeEventListener('keydown', tourOnKeydown, true);
    /* Seen or skipped — either way it does not come back on its own. */
    Store.updateSettings({ tourSeen: true });
    if (tourReturn && tourReturn.focus) tourReturn.focus();
    tourReturn = null;
  }

  function tourGo(step) {
    if (!tour) return;
    tour.step = Math.max(0, Math.min(step, tourSteps().length - 1));
    paintTour();
  }

  function tourNext() {
    if (!tour) return;
    if (tour.step >= tourSteps().length - 1) closeTour();
    else tourGo(tour.step + 1);
  }

  function tourPrev() {
    if (tour) tourGo(tour.step - 1);
  }

  function tourOnKeydown(event) {
    if (!tour) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeTour();
      return;
    }
    if (event.key === 'ArrowRight') { event.preventDefault(); tourNext(); return; }
    if (event.key === 'ArrowLeft') { event.preventDefault(); tourPrev(); return; }
    if (event.key !== 'Tab') return;
    var root = $('#tour');
    if (!root) return;
    var focusables = root.querySelectorAll('button:not([disabled])');
    if (!focusables.length) return;
    var first = focusables[0];
    var last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /* --------------------------------------------------- transaction form */
  function txFormHtml(draft, errors) {
    var cats = Store.categories(draft.type);
    var errorList = Object.keys(errors);
    var summary = errorList.length
      ? '<div class="error-summary" role="alert" tabindex="-1" id="error-summary">' +
        '<p class="error-summary__title">' + icon('alert', 18) + 'There is a problem</p>' +
        '<ul>' + errorList.map(function (k) {
          return '<li><a href="#f-' + k + '" data-action="focus-field" data-field="' + k + '">' + esc(errors[k]) + '</a></li>';
        }).join('') + '</ul></div>'
      : '';

    function fieldError(name) {
      if (!errors[name]) return '';
      return '<p class="field__error" id="e-' + name + '" role="alert">' + icon('alert', 14) + esc(errors[name]) + '</p>';
    }

    return (
      summary +
      '<div class="segmented" role="group" aria-label="Transaction type">' +
      '<button type="button" class="segmented__opt" data-action="tx-form-type" data-type="expense" aria-pressed="' + (draft.type === 'expense') + '">Expense</button>' +
      '<button type="button" class="segmented__opt" data-action="tx-form-type" data-type="income" aria-pressed="' + (draft.type === 'income') + '">Income</button>' +
      '</div>' +

      '<div class="field' + (errors.amount ? ' field--invalid' : '') + '" id="f-amount">' +
      '<label class="field__label" for="amt">Amount</label>' +
      '<div class="amount-wrap">' +
      '<span class="amount-wrap__symbol tnum" aria-hidden="true">' + esc(Store.currency().symbol) + '</span>' +
      '<input class="input input--amount tnum" id="amt" name="amount" type="text" inputmode="decimal" ' +
      'value="' + esc(draft.amount === '' || draft.amount == null ? '' : String(draft.amount)) + '" ' +
      'placeholder="0.00" autocomplete="off" ' +
      'aria-describedby="' + (errors.amount ? 'e-amount' : 'amount-hint') + '"' + (errors.amount ? ' aria-invalid="true"' : '') + '>' +
      '</div>' +
      (errors.amount ? fieldError('amount') : '<p class="field__hint" id="amount-hint">Enter an amount greater than zero.</p>') +
      '</div>' +

      '<div class="field' + (errors.categoryId ? ' field--invalid' : '') + '" id="f-categoryId">' +
      '<span class="field__label" id="cat-label">Category</span>' +
      '<div class="cat-grid" role="group" aria-labelledby="cat-label">' +
      (cats.length
        ? cats.map(function (c) {
            return '<button type="button" class="cat-opt" data-action="pick-category" data-id="' + esc(c.id) + '" ' +
              'aria-pressed="' + (draft.categoryId === c.id) + '">' +
              '<span class="cat-opt__icon" style="background:' + c.color + '22;color:' + c.color + '" aria-hidden="true">' + icon(c.icon, 19) + '</span>' +
              '<span class="cat-opt__name">' + esc(c.name) + '</span>' +
              (draft.categoryId === c.id ? '<span class="sr-only">Selected</span>' : '') +
              '</button>';
          }).join('')
        : '<p class="text-sm muted">No categories available for this type.</p>') +
      '</div>' +
      '<input type="hidden" id="cat-value" value="' + esc(draft.categoryId || '') + '">' +
      fieldError('categoryId') +
      '</div>' +

      ROW(
        FIELD('field', 'date', 'Date',
          '<input class="input" id="date" type="date" value="' + esc(draft.date) + '" ' +
          (errors.date ? 'aria-invalid="true" aria-describedby="e-date"' : '') + '>',
          fieldError('date')) +
        FIELD('field', 'method', 'Paid with',
          '<select class="select" id="method">' +
          Store.PAYMENT_METHODS.map(function (m) {
            return '<option value="' + m.id + '"' + (draft.method === m.id ? ' selected' : '') + '>' + esc(m.label) + '</option>';
          }).join('') +
          '</select>', '')
      ) +

      '<div class="field">' +
      '<label class="field__label" for="note">Note</label>' +
      '<input class="input" id="note" type="text" maxlength="60" value="' + esc(draft.note || '') + '" ' +
      'placeholder="What was it for?" aria-describedby="note-hint">' +
      '<p class="field__hint" id="note-hint">Optional, up to 60 characters.</p>' +
      '</div>'
    );
  }

  function ROW(a, b) {
    return '<div class="row" style="gap:12px;align-items:flex-start">' +
      '<div class="grow">' + a + '</div><div class="grow">' + b + '</div></div>';
  }

  function FIELD(cls, name, label, control, error) {
    return '<div class="field' + (error ? ' field--invalid' : '') + '" id="f-' + name + '">' +
      '<label class="field__label" for="' + name + '">' + esc(label) + '</label>' +
      control + error + '</div>';
  }

  function openTxSheet(existing) {
    var isEdit = !!existing;
    var draft = existing
      ? { type: existing.type, amount: existing.amount, categoryId: existing.categoryId, date: existing.date, note: existing.note, method: existing.method || 'upi' }
      : { type: 'expense', amount: '', categoryId: '', date: Store.today(), note: '', method: 'upi' };
    var errors = {};

    activeForm = {
      /* Switching Expense <-> Income rebuilds the form from the live draft, so
         the typed amount, note, date and method survive, and edit mode holds. */
      setType: function (type) {
        if (draft.type === type) return;
        draft.type = type;
        var stillValid = Store.categories(type).some(function (c) { return c.id === draft.categoryId; });
        if (!stillValid) draft.categoryId = '';
        delete errors.categoryId;
        paint();
      },
      setCategory: function (id) {
        draft.categoryId = id;
        delete errors.categoryId;
      }
    };

    function paint() {
      openSheet({
        title: isEdit ? 'Edit transaction' : 'Add transaction',
        autofocus: '#amt',
        body: txFormHtml(draft, errors),
        footer:
          (isEdit ? '<button type="button" class="btn btn--secondary" data-action="delete-tx" data-id="' + esc(existing.id) + '" aria-label="Delete this transaction">' + icon('trash', 16) + 'Delete</button>' : '') +
          '<button type="button" class="btn btn--primary" id="save-tx">' + esc(isEdit ? 'Save changes' : 'Add transaction') + '</button>',
        onMount: function (root) {
          var save = root.querySelector('#save-tx');
          if (save) save.addEventListener('click', submit);
          var amt = root.querySelector('#amt');
          if (amt) {
            amt.addEventListener('input', function () {
              draft.amount = amt.value;
              if (errors.amount) { delete errors.amount; repaintErrors(); }
            });
            amt.addEventListener('blur', function () {
              if (amt.value !== '') validateAmount();
            });
          }
          var note = root.querySelector('#note');
          if (note) note.addEventListener('input', function () { draft.note = note.value; });
          var date = root.querySelector('#date');
          if (date) {
            date.addEventListener('change', function () { draft.date = date.value; });
            date.addEventListener('blur', function () { if (errors.date) { delete errors.date; repaintErrors(); } });
          }
          var method = root.querySelector('#method');
          if (method) method.addEventListener('change', function () { draft.method = method.value; });
        }
      });
    }

    /* Only the error regions are repainted, so the user keeps everything typed. */
    function repaintErrors() {
      var summaryHost = sheet.querySelector('#sheet-body');
      if (!summaryHost) return;
      var old = summaryHost.querySelector('#error-summary');
      var errorKeys = Object.keys(errors);
      if (!errorKeys.length) {
        if (old) old.parentNode.removeChild(old);
      } else {
        var wrap = document.createElement('div');
        wrap.innerHTML = '<div class="error-summary" role="alert" tabindex="-1" id="error-summary">' +
          '<p class="error-summary__title">' + icon('alert', 18) + 'There is a problem</p><ul>' +
          errorKeys.map(function (k) {
            return '<li><a href="#f-' + k + '" data-action="focus-field" data-field="' + k + '">' + esc(errors[k]) + '</a></li>';
          }).join('') + '</ul></div>';
        var fresh = wrap.firstChild;
        if (old) summaryHost.replaceChild(fresh, old);
        else summaryHost.insertBefore(fresh, summaryHost.firstChild);
      }
      ['amount', 'categoryId', 'date'].forEach(function (name) {
        var host = sheet.querySelector('#f-' + (name === 'categoryId' ? 'categoryId' : name));
        var input = sheet.querySelector(name === 'amount' ? '#amt' : name === 'categoryId' ? '#cat-value' : '#date');
        if (!host) return;
        var msg = errors[name];
        var oldErr = host.querySelector('.field__error');
        if (msg) {
          if (!oldErr) {
            var p = document.createElement('p');
            p.className = 'field__error';
            p.id = 'e-' + name;
            p.setAttribute('role', 'alert');
            p.innerHTML = icon('alert', 14) + esc(msg);
            host.appendChild(p);
          } else {
            oldErr.innerHTML = icon('alert', 14) + esc(msg);
          }
          host.classList.add('field--invalid');
          if (input) input.setAttribute('aria-invalid', 'true');
        } else {
          if (oldErr) oldErr.parentNode.removeChild(oldErr);
          host.classList.remove('field--invalid');
          if (input) input.removeAttribute('aria-invalid');
        }
      });
    }

    function validateAmount() {
      var raw = String(draft.amount == null ? '' : draft.amount).replace(/,/g, '').trim();
      if (!raw) { errors.amount = 'Enter an amount.'; return false; }
      var n = Number(raw);
      if (!isFinite(n)) { errors.amount = 'Amount must be a number.'; return false; }
      if (n <= 0) { errors.amount = 'Amount must be greater than zero.'; return false; }
      if (n > 100000000) { errors.amount = 'Amount looks too large.'; return false; }
      draft.amount = n;
      delete errors.amount;
      return true;
    }

    function validate() {
      validateAmount();
      if (!draft.categoryId) errors.categoryId = 'Choose a category.';
      if (!draft.date) errors.date = 'Choose a date.';
      else if (draft.date > Store.today()) errors.date = 'Date cannot be in the future.';
      return Object.keys(errors).length === 0;
    }

    function submit() {
      if (!validate()) {
        repaintErrors();
        var summary = sheet.querySelector('#error-summary');
        if (summary) summary.focus();
        toast({ message: 'Please fix the highlighted fields.' });
        return;
      }
      var payload = {
        type: draft.type,
        amount: Number(draft.amount),
        categoryId: draft.categoryId,
        date: draft.date,
        note: (draft.note || '').trim(),
        method: draft.method
      };
      var affectedMonth = Store.monthKeyOf(payload.date);
      if (isEdit) {
        Store.updateTransaction(existing.id, payload);
        closeSheet();
        render({ keepScroll: true });
        toast({ message: 'Transaction updated.' });
      } else {
        Store.addTransaction(payload);
        closeSheet();
        render({ keepScroll: true });
        toast({ message: 'Transaction added.' });
      }
      if (affectedMonth !== ui.month) {
        toast({ message: 'Saved to ' + Store.monthLabel(affectedMonth) + '. Currently viewing ' + Store.monthLabel(ui.month) + '.' });
      }
    }

    paint();
  }

  /* -------------------------------------------------------- budget editor */
  function openBudgetSheet(categoryId) {
    var isOverall = categoryId === '__overall__';
    var current = isOverall
      ? Store.getState().settings.monthlyBudget
      : (Store.budgets()[categoryId] || '');
    var c = isOverall ? null : Store.category(categoryId);

    openSheet({
      title: isOverall ? 'Overall monthly budget' : 'Budget for ' + c.name,
      body:
        '<div class="field">' +
        '<label class="field__label" for="budget-amount">' + esc((isOverall ? 'Total' : c.name) + ' monthly limit') + '</label>' +
        '<div class="amount-wrap">' +
        '<span class="amount-wrap__symbol" aria-hidden="true">' + esc(Store.currency().symbol) + '</span>' +
        '<input class="input input--amount tnum" id="budget-amount" type="text" inputmode="decimal" value="' + esc(String(current || '')) + '" placeholder="0" autocomplete="off">' +
        '</div>' +
        '<p class="field__hint">Enter 0 to remove this budget.</p>' +
        '</div>',
      footer:
        '<button type="button" class="btn btn--secondary" data-action="sheet-dismiss">Cancel</button>' +
        '<button type="button" class="btn btn--primary" id="save-budget">Save budget</button>',
      onMount: function (root) {
        var input = root.querySelector('#budget-amount');
        if (input) input.focus();
        var save = root.querySelector('#save-budget');
        save.addEventListener('click', function () {
          var raw = String(input.value).replace(/,/g, '').trim();
          var value = raw === '' ? 0 : Number(raw);
          if (!isFinite(value) || value < 0) {
            toast({ message: 'Enter a valid amount of zero or more.' });
            input.setAttribute('aria-invalid', 'true');
            input.focus();
            return;
          }
          if (isOverall) Store.updateSettings({ monthlyBudget: value });
          else Store.setBudget(categoryId, value);
          closeSheet();
          render({ keepScroll: true });
          toast({ message: value > 0 ? 'Budget saved.' : 'Budget removed.' });
        });
      }
    });
  }

  /* ---------------------------------------------------------------- theme */
  /* ---------------------------------------------------------- goal sheets */
  function bindInput(root, selector, onValue) {
    var el = root.querySelector(selector);
    if (!el) return null;
    el.addEventListener('input', function () { onValue(el.value); });
    el.addEventListener('change', function () { onValue(el.value); });
    return el;
  }

  function amountField(name, label, value, errors, opts) {
    opts = opts || {};
    var symbol = esc(Store.currency().symbol);
    return (
      '<div class="field' + (errors[name] ? ' field--invalid' : '') + '" id="f-' + name + '">' +
      '<label class="field__label" for="' + name + '">' + esc(label) + '</label>' +
      '<div class="amount-wrap">' +
      '<span class="amount-wrap__symbol tnum" aria-hidden="true">' + symbol + '</span>' +
      '<input class="input tnum' + (opts.hero ? ' input--amount' : '') + '" id="' + name + '" type="text" ' +
      'inputmode="decimal" value="' + esc(value === '' || value == null ? '' : String(value)) + '" ' +
      'placeholder="0"' + (opts.hero ? '' : ' style="padding-left:46px"') + ' autocomplete="off">' +
      '</div>' +
      (opts.hint ? '<p class="field__hint">' + esc(opts.hint) + '</p>' : '') +
      fieldErrorHtml(name, errors) +
      '</div>'
    );
  }

  function goalFormHtml(draft, errors) {
    return (
      errorSummaryHtml(errors) +
      '<div class="field' + (errors.name ? ' field--invalid' : '') + '" id="f-name">' +
      '<label class="field__label" for="name">Goal name</label>' +
      '<input class="input" id="name" type="text" maxlength="40" value="' + esc(draft.name) + '" placeholder="e.g. Emergency fund" autocomplete="off">' +
      fieldErrorHtml('name', errors) +
      '</div>' +

      amountField('target', 'Target amount', draft.target, errors, { hero: true }) +
      amountField('saved', 'Saved so far', draft.saved, errors, { hint: 'Optional — you can add money to a goal at any time.' }) +

      '<div class="field">' +
      '<label class="field__label" for="deadline">Target date</label>' +
      '<input class="input" id="deadline" type="date" value="' + esc(draft.deadline) + '">' +
      '<p class="field__hint">Optional. Leave blank for an open-ended goal.</p>' +
      '</div>' +

      '<div class="field">' +
      '<span class="field__label" id="goal-icon-label">Icon</span>' +
      '<div class="chips" role="group" aria-labelledby="goal-icon-label">' +
      GOAL_ICONS.map(function (name) {
        return '<button type="button" class="chip chip--icon" data-action="goal-icon" data-icon="' + name + '" ' +
          'aria-pressed="' + (draft.icon === name) + '" aria-label="' + name + ' icon">' + icon(name, 18) + '</button>';
      }).join('') +
      '</div></div>' +

      '<div class="field">' +
      '<span class="field__label" id="goal-color-label">Colour</span>' +
      '<div class="chips" role="group" aria-labelledby="goal-color-label">' +
      GOAL_COLORS.map(function (hex) {
        return '<button type="button" class="chip chip--swatch" data-action="goal-color" data-color="' + hex + '" ' +
          'aria-pressed="' + (draft.color === hex) + '" aria-label="Colour ' + hex + '">' +
          '<span class="chip__dot" style="background:' + hex + '"></span></button>';
      }).join('') +
      '</div></div>'
    );
  }

  function openGoalSheet(existing) {
    var isEdit = !!existing;
    var draft = existing
      ? { name: existing.name, target: existing.target, saved: existing.saved, icon: existing.icon, color: existing.color, deadline: existing.deadline || '' }
      : { name: '', target: '', saved: '', icon: 'target', color: GOAL_COLORS[0], deadline: '' };
    var errors = {};

    activeForm = {
      /* Icon and colour chips only repaint their own pressed state in onClick,
         so the pick is written straight onto the live draft and survives Save. */
      setAppearance: function (kind, value) {
        if (kind === 'icon') draft.icon = value;
        else draft.color = value;
      }
    };

    function paint() {
      openSheet({
        title: isEdit ? 'Edit goal' : 'New savings goal',
        autofocus: '#name',
        body: goalFormHtml(draft, errors),
        footer:
          (isEdit ? '<button type="button" class="btn btn--secondary" data-action="goal-delete" data-id="' + esc(existing.id) + '">' + icon('trash', 16) + 'Delete</button>' : '') +
          '<button type="button" class="btn btn--primary" id="save-goal">' + esc(isEdit ? 'Save changes' : 'Create goal') + '</button>',
        onMount: function (root) {
          bindInput(root, '#name', function (v) { draft.name = v; });
          bindInput(root, '#target', function (v) { draft.target = v; });
          bindInput(root, '#saved', function (v) { draft.saved = v; });
          bindInput(root, '#deadline', function (v) { draft.deadline = v; });
          var save = root.querySelector('#save-goal');
          if (save) save.addEventListener('click', submit);
        }
      });
    }

    function submit() {
      errors = {};
      var name = String(draft.name || '').trim();
      if (!name) errors.name = 'Give the goal a name.';
      var target = readAmount(draft.target);
      if (!isFinite(target) || target <= 0) errors.target = 'Enter a target greater than zero.';
      var saved = draft.saved === '' ? 0 : readAmount(draft.saved);
      if (!isFinite(saved) || saved < 0) errors.saved = 'Saved amount cannot be negative.';
      if (Object.keys(errors).length) {
        paint();
        var summary = sheet.querySelector('#error-summary');
        if (summary) summary.focus();
        toast({ message: 'Please fix the highlighted fields.' });
        return;
      }
      var payload = {
        name: name,
        target: target,
        saved: saved,
        icon: draft.icon,
        color: draft.color,
        deadline: draft.deadline || null
      };
      if (isEdit) {
        Store.updateGoal(existing.id, payload);
        closeSheet();
        render({ keepScroll: true });
        toast({ message: 'Goal updated.' });
      } else {
        Store.addGoal(payload);
        closeSheet();
        render({ keepScroll: true });
        toast({ message: 'Goal created.' });
      }
    }

    paint();
  }

  function openContributeSheet(goal) {
    var p = Store.goalProgress(goal);
    var pct = p.ratio * 100;
    openSheet({
      title: 'Add to ' + goal.name,
      autofocus: '#contribute-amount',
      body:
        '<div class="row row--between" style="align-items:baseline">' +
        '<span class="text-sm muted">Saved so far</span>' +
        '<span class="tnum" style="font-weight:700">' + esc(Store.money(goal.saved)) + ' / ' + esc(Store.money(goal.target)) + '</span>' +
        '</div>' +
        '<div class="progress" role="img" aria-label="' + esc(goal.name) + ': ' + pct.toFixed(0) + ' percent saved">' +
        '<div class="progress__bar" style="width:' + pct.toFixed(1) + '%;background:' + goal.color + '"></div></div>' +
        '<div class="field">' +
        '<label class="field__label" for="contribute-amount">Amount to add</label>' +
        '<div class="amount-wrap">' +
        '<span class="amount-wrap__symbol tnum" aria-hidden="true">' + esc(Store.currency().symbol) + '</span>' +
        '<input class="input input--amount tnum" id="contribute-amount" type="text" inputmode="decimal" value="" placeholder="0" autocomplete="off">' +
        '</div>' +
        '<div class="chips" style="margin-top:10px">' +
        CONTRIBUTE_QUICK.map(function (q) {
          return '<button type="button" class="chip" data-action="contribute-quick" data-amount="' + q + '">+ ' +
            esc(Store.moneyCompact(q)) + '</button>';
        }).join('') +
        '</div>' +
        '<p class="field__hint">Still needed to reach this goal: ' + esc(Store.money(p.remaining)) + '.</p>' +
        '</div>',
      footer:
        '<button type="button" class="btn btn--secondary" data-action="sheet-dismiss">Cancel</button>' +
        '<button type="button" class="btn btn--primary" id="save-contribute">Add money</button>',
      onMount: function (root) {
        var input = root.querySelector('#contribute-amount');
        var save = root.querySelector('#save-contribute');
        if (input) input.focus();
        if (!save) return;
        save.addEventListener('click', function () {
          var n = readAmount(input.value);
          if (!isFinite(n) || n <= 0) {
            toast({ message: 'Enter an amount greater than zero.' });
            input.setAttribute('aria-invalid', 'true');
            input.focus();
            return;
          }
          Store.contributeGoal(goal.id, n);
          closeSheet();
          render({ keepScroll: true });
          toast({ message: 'Added ' + Store.money(n) + ' to ' + goal.name + '.' });
        });
      }
    });
  }

  /* ------------------------------------------------------ recurring sheets */
  function recurringFormHtml(draft, errors) {
    var cats = Store.categories(draft.type);
    return (
      errorSummaryHtml(errors) +

      '<div class="segmented" role="group" aria-label="Recurring type">' +
      '<button type="button" class="segmented__opt" data-action="rec-form-type" data-type="expense" aria-pressed="' + (draft.type === 'expense') + '">Expense</button>' +
      '<button type="button" class="segmented__opt" data-action="rec-form-type" data-type="income" aria-pressed="' + (draft.type === 'income') + '">Income</button>' +
      '</div>' +

      amountField('recAmount', 'Amount', draft.amount, errors, { hero: true }) +

      '<div class="field' + (errors.categoryId ? ' field--invalid' : '') + '" id="f-categoryId">' +
      '<span class="field__label" id="rec-cat-label">Category</span>' +
      '<div class="cat-grid" role="group" aria-labelledby="rec-cat-label">' +
      cats.map(function (c) {
        return '<button type="button" class="cat-opt" data-action="pick-category" data-id="' + esc(c.id) + '" ' +
          'aria-pressed="' + (draft.categoryId === c.id) + '">' +
          '<span class="cat-opt__icon" style="background:' + c.color + '22;color:' + c.color + '" aria-hidden="true">' + icon(c.icon, 19) + '</span>' +
          '<span class="cat-opt__name">' + esc(c.name) + '</span>' +
          '</button>';
      }).join('') +
      '</div>' +
      '<input type="hidden" id="cat-value" value="' + esc(draft.categoryId || '') + '">' +
      fieldErrorHtml('categoryId', errors) +
      '</div>' +

      '<div class="field">' +
      '<span class="field__label" id="rec-freq-label">Repeats</span>' +
      '<div class="segmented" role="group" aria-labelledby="rec-freq-label">' +
      '<button type="button" class="segmented__opt" data-action="rec-frequency" data-frequency="monthly" aria-pressed="' + (draft.frequency === 'monthly') + '">Monthly</button>' +
      '<button type="button" class="segmented__opt" data-action="rec-frequency" data-frequency="weekly" aria-pressed="' + (draft.frequency === 'weekly') + '">Weekly</button>' +
      '</div></div>' +

      '<div class="field' + (errors.nextDate ? ' field--invalid' : '') + '" id="f-nextDate">' +
      '<label class="field__label" for="nextDate">Next on</label>' +
      '<input class="input" id="nextDate" type="date" value="' + esc(draft.nextDate) + '">' +
      '<p class="field__hint">Every date up to today is posted as a transaction straight away.</p>' +
      fieldErrorHtml('nextDate', errors) +
      '</div>' +

      '<div class="field">' +
      '<label class="field__label" for="rec-note">Note</label>' +
      '<input class="input" id="rec-note" type="text" maxlength="60" value="' + esc(draft.note || '') + '" placeholder="e.g. Broadband bill" autocomplete="off">' +
      '</div>' +

      '<div class="field">' +
      '<label class="field__label" for="rec-method">Paid with</label>' +
      '<select class="select" id="rec-method">' +
      Store.PAYMENT_METHODS.map(function (m) {
        return '<option value="' + m.id + '"' + (draft.method === m.id ? ' selected' : '') + '>' + esc(m.label) + '</option>';
      }).join('') +
      '</select>' +
      '</div>'
    );
  }

  function openRecurringSheet(existing) {
    var isEdit = !!existing;
    var draft = existing
      ? {
          type: existing.type, amount: existing.amount, categoryId: existing.categoryId,
          note: existing.note, method: existing.method || 'upi',
          frequency: existing.frequency === 'weekly' ? 'weekly' : 'monthly', nextDate: existing.nextDate
        }
      : { type: 'expense', amount: '', categoryId: '', note: '', method: 'upi', frequency: 'monthly', nextDate: Store.today() };
    var errors = {};

    activeForm = {
      /* Switching Expense <-> Income rebuilds the form from the live draft, so
         the typed amount, note and date survive, and edit mode holds. */
      setType: function (type) {
        if (draft.type === type) return;
        draft.type = type;
        var stillValid = Store.categories(type).some(function (c) { return c.id === draft.categoryId; });
        if (!stillValid) draft.categoryId = '';
        delete errors.categoryId;
        paint();
      },
      setCategory: function (id) {
        draft.categoryId = id;
        delete errors.categoryId;
      },
      setFrequency: function (frequency) {
        draft.frequency = frequency;
      }
    };

    function paint() {
      openSheet({
        title: isEdit ? 'Edit recurring rule' : 'New recurring rule',
        autofocus: '#recAmount',
        body: recurringFormHtml(draft, errors),
        footer:
          (isEdit ? '<button type="button" class="btn btn--secondary" data-action="rec-delete" data-id="' + esc(existing.id) + '">' + icon('trash', 16) + 'Delete</button>' : '') +
          '<button type="button" class="btn btn--primary" id="save-rec">' + esc(isEdit ? 'Save changes' : 'Create rule') + '</button>',
        onMount: function (root) {
          bindInput(root, '#recAmount', function (v) { draft.amount = v; });
          bindInput(root, '#rec-note', function (v) { draft.note = v; });
          bindInput(root, '#nextDate', function (v) { draft.nextDate = v; });
          bindInput(root, '#rec-method', function (v) { draft.method = v; });
          var save = root.querySelector('#save-rec');
          if (save) save.addEventListener('click', submit);
        }
      });
    }

    function submit() {
      errors = {};
      var amount = readAmount(draft.amount);
      if (!isFinite(amount) || amount <= 0) errors.recAmount = 'Enter an amount greater than zero.';
      if (!draft.categoryId) errors.categoryId = 'Choose a category.';
      if (!draft.nextDate) errors.nextDate = 'Choose the next date.';
      if (Object.keys(errors).length) {
        paint();
        var summary = sheet.querySelector('#error-summary');
        if (summary) summary.focus();
        toast({ message: 'Please fix the highlighted fields.' });
        return;
      }
      var payload = {
        type: draft.type,
        amount: amount,
        categoryId: draft.categoryId,
        note: String(draft.note || '').trim(),
        method: draft.method,
        frequency: draft.frequency,
        nextDate: draft.nextDate
      };
      if (isEdit) Store.updateRecurring(existing.id, payload);
      else Store.addRecurring(payload);
      var posted = Store.runRecurring();
      closeSheet();
      render({ keepScroll: true });
      toast({
        message: (isEdit ? 'Rule updated.' : 'Rule saved.') +
          (posted ? ' ' + posted + ' transaction' + (posted === 1 ? '' : 's') + ' posted.' : '')
      });
    }

    paint();
  }

  /* ---------------------------------------------------------------- theme */
  function applyTheme() {
    var theme = Store.getState().settings.theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#eef2f8' : '#0f172a');
  }

  /* --------------------------------------------------------------- events */
  var searchTimer = null;

  function onInput(event) {
    var target = event.target;
    if (!target || !target.dataset) return;
    var field = target.dataset.field;

    if (field === 'q') {
      ui.q = target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        render({ keepScroll: true, focusSearch: false });
        var box = $('#tx-search');
        if (box) {
          box.focus();
          box.setSelectionRange(box.value.length, box.value.length);
        }
      }, 180);
      return;
    }
    if (field === 'userName') {
      Store.updateSettings({ userName: target.value });
      return;
    }
  }

  function onChange(event) {
    var target = event.target;
    if (!target || !target.dataset) return;
    var field = target.dataset.field;

    if (field === 'category') { ui.category = target.value; render({ keepScroll: true }); return; }
    if (field === 'sort') { ui.sort = target.value; render({ keepScroll: true }); return; }
    if (field === 'currency') {
      Store.updateSettings({ currency: target.value });
      render({ keepScroll: true });
      toast({ message: 'Currency set to ' + target.value + '.' });
      return;
    }
    if (field === 'monthlyBudget') {
      var value = Number(String(target.value).replace(/[^0-9.]/g, '')) || 0;
      Store.updateSettings({ monthlyBudget: value });
      return;
    }
    if (target.id === 'import-file') {
      var file = target.files && target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          Store.importJson(String(reader.result));
          applyTheme();
          ui.month = defaultMonth();
          render();
          toast({ message: 'Data imported successfully.' });
        } catch (err) {
          toast({ message: 'That file could not be read as Spendly data.' });
        }
      };
      reader.readAsText(file);
      target.value = '';
    }
  }

  function onClick(event) {
    /* Chart data-table toggles are emitted by charts.js, not by a data-action. */
    var chartToggle = event.target.closest ? event.target.closest('[data-chart-table]') : null;
    if (chartToggle) {
      var wrapper = chartToggle.parentNode.querySelector('.chart-table');
      if (!wrapper) return;
      var willShow = wrapper.hasAttribute('hidden');
      if (willShow) wrapper.removeAttribute('hidden');
      else wrapper.setAttribute('hidden', '');
      chartToggle.setAttribute('aria-expanded', String(willShow));
      chartToggle.textContent = willShow ? 'Hide data table' : 'Show data table';
      return;
    }

    var trigger = event.target.closest ? event.target.closest('[data-action]') : null;
    if (!trigger) return;
    var action = trigger.dataset.action;

    if (action === 'tab') {
      ui.tab = trigger.dataset.tab;
      render();
      return;
    }
    if (action === 'month-prev') { ui.month = Store.shiftMonth(ui.month, -1); render(); return; }
    if (action === 'month-next') { ui.month = Store.shiftMonth(ui.month, 1); render(); return; }
    if (action === 'go-transactions') { ui.tab = 'transactions'; render(); return; }
    if (action === 'go-budgets') { ui.tab = 'budgets'; render(); return; }
    if (action === 'go-plan') { ui.tab = 'plan'; render(); return; }

    if (action === 'tour-next') { tourNext(); return; }
    if (action === 'tour-prev') { tourPrev(); return; }
    if (action === 'tour-skip') { closeTour(); return; }
    if (action === 'tour-replay') { openTour(); return; }
    if (action === 'tour-go') {
      /* Step 0 is the welcome card, so tab n sits at step n + 1. */
      var tourStep = 0;
      for (var ti = 0; ti < TABS.length; ti++) {
        if (TABS[ti].id === trigger.dataset.tab) tourStep = ti + 1;
      }
      tourGo(tourStep);
      return;
    }

    if (action === 'search-scope') {
      /* FR-14: flip the Activity search between the visible month and all time. */
      ui.allMonths = !ui.allMonths;
      render({ keepScroll: true });
      toast({ message: ui.allMonths ? 'Searching all months.' : 'Searching ' + Store.monthLabel(ui.month) + '.' });
      return;
    }

    if (action === 'goal-add') { openGoalSheet(null); return; }
    if (action === 'goal-edit') {
      var goalId = trigger.dataset.id;
      var goal = Store.goals().filter(function (g) { return g.id === goalId; })[0];
      if (goal) openGoalSheet(goal);
      return;
    }
    if (action === 'goal-contribute') {
      var contributeId = trigger.dataset.id;
      var target = Store.goals().filter(function (g) { return g.id === contributeId; })[0];
      if (target) openContributeSheet(target);
      return;
    }
    if (action === 'goal-delete') {
      var removeId = trigger.dataset.id;
      var doomed = Store.goals().filter(function (g) { return g.id === removeId; })[0];
      if (!doomed) return;
      confirmDialog({
        title: 'Delete this goal?',
        message: doomed.name + ' — ' + Store.money(doomed.saved) + ' set aside of ' + Store.money(doomed.target),
        detail: 'Transactions already recorded are not affected.',
        confirmLabel: 'Delete goal',
        danger: true,
        onConfirm: function () {
          Store.removeGoal(removeId);
          render({ keepScroll: true });
          toast({ message: 'Goal deleted.' });
        }
      });
      return;
    }

    if (action === 'rec-add') { openRecurringSheet(null); return; }
    if (action === 'rec-edit') {
      var recId = trigger.dataset.id;
      var rule = Store.recurring().filter(function (r) { return r.id === recId; })[0];
      if (rule) openRecurringSheet(rule);
      return;
    }
    if (action === 'rec-toggle') {
      var toggleId = trigger.dataset.id;
      var current = Store.recurring().filter(function (r) { return r.id === toggleId; })[0];
      if (!current) return;
      Store.updateRecurring(toggleId, { active: !current.active });
      render({ keepScroll: true });
      toast({ message: current.active ? 'Rule paused.' : 'Rule resumed.' });
      return;
    }
    if (action === 'rec-delete') {
      var deleteRecId = trigger.dataset.id;
      var gone = Store.recurring().filter(function (r) { return r.id === deleteRecId; })[0];
      if (!gone) return;
      confirmDialog({
        title: 'Delete this recurring rule?',
        message: Store.category(gone.categoryId).name + ' — ' + Store.money(gone.amount) + (gone.frequency === 'weekly' ? ' weekly' : ' monthly'),
        detail: 'Transactions already posted are kept.',
        confirmLabel: 'Delete rule',
        danger: true,
        onConfirm: function () {
          Store.removeRecurring(deleteRecId);
          render({ keepScroll: true });
          toast({ message: 'Recurring rule deleted.' });
        }
      });
      return;
    }
    if (action === 'rec-post-due') {
      var posted = Store.runRecurring();
      render({ keepScroll: true });
      toast({ message: posted ? posted + ' transaction' + (posted === 1 ? '' : 's') + ' posted.' : 'Nothing was due.' });
      return;
    }

    if (action === 'theme') {
      Store.updateSettings({ theme: trigger.dataset.theme });
      applyTheme();
      render({ keepScroll: true });
      return;
    }

    if (action === 'add-tx') { openTxSheet(null); return; }

    if (action === 'tx-open') {
      var id = trigger.dataset.id;
      var found = Store.transactions().filter(function (t) { return t.id === id; })[0];
      if (found) openTxSheet(found);
      return;
    }

    if (action === 'clear-filters') {
      ui.q = ''; ui.type = 'all'; ui.category = 'all'; ui.sort = 'date-desc';
      render();
      return;
    }

    if (action === 'tx-type') { ui.type = trigger.dataset.type; render({ keepScroll: true }); return; }

    if (action === 'tx-form-type' || action === 'rec-form-type') {
      /* The live draft is held by the open form, so switching type rebuilds the
         form in place and keeps everything already typed — including edit mode. */
      if (activeForm) activeForm.setType(trigger.dataset.type);
      return;
    }

    if (action === 'rec-frequency') {
      if (activeForm && activeForm.setFrequency) activeForm.setFrequency(trigger.dataset.frequency);
      var freqButtons = sheet.querySelectorAll('[data-action="rec-frequency"]');
      Array.prototype.forEach.call(freqButtons, function (opt) {
        opt.setAttribute('aria-pressed', String(opt.dataset.frequency === trigger.dataset.frequency));
      });
      return;
    }

    if (action === 'pick-category') {
      var picked = trigger.dataset.id;
      if (activeForm) activeForm.setCategory(picked);
      var hidden = sheet.querySelector('#cat-value');
      if (hidden) hidden.value = picked;
      var options = sheet.querySelectorAll('.cat-opt');
      Array.prototype.forEach.call(options, function (opt) {
        opt.setAttribute('aria-pressed', String(opt.dataset.id === picked));
      });
      var host = sheet.querySelector('#f-categoryId');
      if (host) {
        host.classList.remove('field--invalid');
        var err = host.querySelector('.field__error');
        if (err) err.parentNode.removeChild(err);
      }
      return;
    }

    if (action === 'goal-icon' || action === 'goal-color') {
      if (activeForm) activeForm.setAppearance(action === 'goal-icon' ? 'icon' : 'color', trigger.dataset.icon || trigger.dataset.color);
      var swatches = sheet.querySelectorAll('[data-action="' + action + '"]');
      Array.prototype.forEach.call(swatches, function (opt) {
        opt.setAttribute('aria-pressed', String(opt === trigger));
      });
      return;
    }

    if (action === 'contribute-quick') {
      var quick = sheet.querySelector('#contribute-amount');
      if (quick) {
        var sum = readAmount(quick.value) || 0;
        quick.value = String(Store.round2(sum + Number(trigger.dataset.amount)));
        quick.focus();
      }
      return;
    }

    if (action === 'focus-field') {
      var field = trigger.dataset.field;
      var el = sheet.querySelector(field === 'amount' ? '#amt' : field === 'categoryId' ? '.cat-opt' : '#' + field);
      if (el) el.focus();
      return;
    }

    if (action === 'delete-tx') {
      var delId = trigger.dataset.id;
      var tx = Store.transactions().filter(function (t) { return t.id === delId; })[0];
      if (!tx) return;
      closeSheet();
      confirmDialog({
        title: 'Delete this transaction?',
        message: (tx.note || Store.category(tx.categoryId).name) + ' — ' + Store.money(tx.amount),
        detail: 'You can undo this straight after deleting.',
        confirmLabel: 'Delete',
        danger: true,
        onConfirm: function () {
          var removed = Store.removeTransaction(delId);
          render({ keepScroll: true });
          toast({
            message: 'Transaction deleted.',
            actionLabel: 'Undo',
            duration: 6000,
            onAction: function () {
              Store.restoreTransaction(removed);
              render({ keepScroll: true });
              toast({ message: 'Transaction restored.' });
            }
          });
        }
      });
      return;
    }

    if (action === 'edit-overall-budget' || action === 'budget-edit') {
      var cid = action === 'edit-overall-budget' ? '__overall__' : trigger.dataset.id;
      openBudgetSheet(cid);
      return;
    }

    if (action === 'sheet-dismiss') { closeSheet(); return; }

    if (action === 'export') {
      var blob = new Blob([Store.exportJson()], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'spendly-backup-' + Store.today() + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      toast({ message: 'Backup downloaded.' });
      return;
    }

    if (action === 'export-csv') {
      /* The CSV is spreadsheet-ready: amounts are plain decimals, never
         formatted with the currency symbol, so Excel and Sheets parse them. */
      var csvBlob = new Blob([Store.exportCsv()], { type: 'text/csv;charset=utf-8' });
      var csvUrl = URL.createObjectURL(csvBlob);
      var csvLink = document.createElement('a');
      csvLink.href = csvUrl;
      csvLink.download = 'spendly-transactions-' + Store.today() + '.csv';
      document.body.appendChild(csvLink);
      csvLink.click();
      document.body.removeChild(csvLink);
      setTimeout(function () { URL.revokeObjectURL(csvUrl); }, 1000);
      toast({ message: 'CSV exported.' });
      return;
    }

    if (action === 'db-flush') {
      var pending = Store.flush();
      var done = function () { toast({ message: 'Saved to ' + Store.mode() + '.' }); };
      if (pending && typeof pending.then === 'function') pending.then(done, done);
      else done();
      return;
    }

    if (action === 'import') {
      var fileInput = $('#import-file');
      if (fileInput) fileInput.click();
      return;
    }

    if (action === 'sample') {
      confirmDialog({
        title: 'Load sample data?',
        message: 'This replaces everything currently stored with a demo dataset.',
        confirmLabel: 'Load sample',
        onConfirm: function () {
          Store.reset('sample');
          applyTheme();
          ui.month = defaultMonth();
          ui.tab = 'home';
          render();
          toast({ message: 'Sample data loaded.' });
        }
      });
      return;
    }

    if (action === 'reset') {
      confirmDialog({
        title: 'Clear all data?',
        message: 'Every transaction, budget and setting stored in this browser will be removed.',
        detail: 'Export a backup first if you want to keep it.',
        confirmLabel: 'Clear everything',
        danger: true,
        onConfirm: function () {
          Store.reset('empty');
          applyTheme();
          ui.month = defaultMonth();
          ui.tab = 'home';
          render();
          toast({ message: 'All data cleared. Starting fresh.' });
        }
      });
      return;
    }

    if (action === 'add-tx-from-empty') { openTxSheet(null); return; }
  }

  /* ------------------------------------------------------------------ init */
  function init() {
    /* Synchronous first paint from the localStorage mirror, then adopt the
       IndexedDB snapshot when it has data (DR-02). Repainting only on a real
       change keeps the first paint cheap and flash-free. */
    Store.load();
    applyTheme();
    ui.month = defaultMonth();

    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);

    $('#fab').addEventListener('click', function () { openTxSheet(null); });

    render();

    Store.hydrate(function (changed) {
      if (changed) {
        applyTheme();
        ui.month = defaultMonth();
        render({ keepScroll: true });
      }
      /* FR-25. First run only. Deferred past hydration so a returning user whose
         cache was cleared is not walked through the tabs a second time. */
      if (!Store.getState().settings.tourSeen) openTour();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

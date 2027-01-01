/* ==========================================================================
   Spendly — data layer
   Single source of truth for categories, transactions, budgets, goals,
   recurring rules and settings.

   Persistence: IndexedDB (assets/js/db.js) is the system of record. A small
   localStorage mirror is kept so the pre-paint theme script can run
   synchronously, and so the app still works where IndexedDB is unavailable.
   See docs/PRD.md (§ Data architecture) and docs/REQUIREMENTS.md (DR-01..DR-09).
   Framework-free, attaches to window.Store.
   ========================================================================== */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'spendly.data.v1';
  var SCHEMA_VERSION = 2;
  var DB_WRITE_DEBOUNCE = 250;

  /* ------------------------------------------------------------ currencies */
  /* INR leads the list: it is the product default (FR-01). */
  var CURRENCIES = [
    { code: 'INR', symbol: '₹', locale: 'en-IN' },
    { code: 'USD', symbol: '$', locale: 'en-US' },
    { code: 'EUR', symbol: '€', locale: 'de-DE' },
    { code: 'GBP', symbol: '£', locale: 'en-GB' },
    { code: 'AED', symbol: 'د.إ', locale: 'ar-AE' },
    { code: 'SGD', symbol: 'S$', locale: 'en-SG' },
    { code: 'AUD', symbol: 'A$', locale: 'en-AU' },
    { code: 'JPY', symbol: '¥', locale: 'ja-JP' },
    { code: 'CNY', symbol: '¥', locale: 'zh-CN' }
  ];

  var PAYMENT_METHODS = [
    { id: 'upi', label: 'UPI' },
    { id: 'card', label: 'Card' },
    { id: 'cash', label: 'Cash' },
    { id: 'netbanking', label: 'Net banking' },
    { id: 'wallet', label: 'Mobile wallet' }
  ];

  /* ----------------------------------------------------------- categories */
  var DEFAULT_CATEGORIES = [
    { id: 'food', name: 'Food & Dining', type: 'expense', icon: 'fork', color: '#f97316' },
    { id: 'transport', name: 'Transport', type: 'expense', icon: 'car', color: '#3b82f6' },
    { id: 'groceries', name: 'Groceries', type: 'expense', icon: 'bag', color: '#84cc16' },
    { id: 'shopping', name: 'Shopping', type: 'expense', icon: 'bag', color: '#ec4899' },
    { id: 'housing', name: 'Rent & Utilities', type: 'expense', icon: 'home', color: '#8b5cf6' },
    { id: 'bills', name: 'Bills & Subscriptions', type: 'expense', icon: 'receipt', color: '#14b8a6' },
    { id: 'health', name: 'Health', type: 'expense', icon: 'heart', color: '#ef4444' },
    { id: 'entertainment', name: 'Entertainment', type: 'expense', icon: 'play', color: '#a855f7' },
    { id: 'education', name: 'Education', type: 'expense', icon: 'book', color: '#22c55e' },
    { id: 'travel', name: 'Travel', type: 'expense', icon: 'plane', color: '#06b6d4' },
    { id: 'other', name: 'Other', type: 'expense', icon: 'dots', color: '#64748b' },
    { id: 'salary', name: 'Salary', type: 'income', icon: 'wallet', color: '#22c55e' },
    { id: 'freelance', name: 'Freelance', type: 'income', icon: 'laptop', color: '#14b8a6' },
    { id: 'investment', name: 'Investment', type: 'income', icon: 'trend', color: '#3b82f6' },
    { id: 'gift', name: 'Gifts', type: 'income', icon: 'gift', color: '#ec4899' }
  ];

  /* Monthly limits, in rupees — matched to the seeded spending profile. */
  var DEFAULT_BUDGETS = {
    food: 9000,
    transport: 4000,
    groceries: 12000,
    shopping: 8000,
    housing: 22000,
    bills: 5000,
    health: 4000,
    entertainment: 3000
  };

  var DEFAULT_MONTHLY_BUDGET = 60000;

  /* ------------------------------------------------------------- utilities */
  function uid(prefix) {
    return (prefix || 't') + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function isoDay(d) {
    return (
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0')
    );
  }

  function today() {
    return isoDay(new Date());
  }

  function monthKeyOf(iso) {
    return String(iso).slice(0, 7);
  }

  function currentMonthKey() {
    return monthKeyOf(today());
  }

  function shiftMonth(key, delta) {
    var parts = key.split('-');
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1 + delta, 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }

  function daysInMonth(key) {
    var parts = key.split('-');
    return new Date(Number(parts[0]), Number(parts[1]), 0).getDate();
  }

  /* Day-of-month arithmetic that clamps instead of rolling over, so a rule on
     the 31st lands on the 28th/30th in shorter months instead of skipping. */
  function addMonthsClamped(iso, count) {
    var parts = String(iso).split('-');
    var year = Number(parts[0]);
    var month = Number(parts[1]) - 1;
    var day = Number(parts[2]);
    var target = new Date(year, month + count, 1);
    var last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    return isoDay(new Date(target.getFullYear(), target.getMonth(), Math.min(day, last)));
  }

  function addDays(iso, count) {
    var parts = String(iso).split('-');
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]) + count);
    return isoDay(d);
  }

  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  /* Deterministic RNG so the seeded demo dataset is stable between reloads. */
  function makeRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  /* ------------------------------------------------------------ seed data */
  function buildSeed() {
    var rng = makeRng(20270101);
    var todayDate = new Date();
    var txns = [];

    var notes = {
      food: ['Swiggy order', 'Chai and samosa', 'Lunch with team', 'Zomato dinner', 'Filter coffee', 'Bakery'],
      transport: ['Ola ride', 'Metro card top-up', 'Petrol', 'Auto fare', 'Rapido bike'],
      groceries: ['BigBasket order', 'Local sabzi mandi', 'Milk and eggs', 'DMart run', 'Atta and dal'],
      shopping: ['Myntra order', 'Phone case', 'Desk lamp', 'T-shirts', 'Headphones'],
      housing: ['Electricity bill', 'Water bill', 'Society maintenance', 'Home supplies'],
      bills: ['Broadband bill', 'Mobile recharge', 'Streaming subscription', 'Health insurance'],
      health: ['Pharmacy', 'Dentist visit', 'Vitamins', 'Gym membership'],
      entertainment: ['PVR tickets', 'Concert', 'Board game', 'Museum entry'],
      education: ['Course fee', 'Textbook', 'Workshop'],
      travel: ['IRCTC ticket', 'Hotel night', 'Airport cab'],
      other: ['Gift for a friend', 'Donation', 'Misc']
    };
    var amounts = {
      food: [120, 900],
      transport: [40, 550],
      groceries: [350, 3200],
      shopping: [300, 5500],
      housing: [600, 3500],
      bills: [199, 2500],
      health: [200, 3200],
      entertainment: [150, 1600],
      education: [500, 6000],
      travel: [800, 12000],
      other: [100, 2000]
    };
    var expenseIds = DEFAULT_CATEGORIES
      .filter(function (c) { return c.type === 'expense'; })
      .map(function (c) { return c.id; });
    var methods = ['upi', 'upi', 'upi', 'card', 'card', 'cash', 'wallet', 'netbanking'];

    /* Walk back 95 days so there is enough history for trends and comparisons. */
    for (var back = 95; back >= 0; back--) {
      var d = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate() - back);
      /* Weekends are busier for discretionary spend. */
      var weekend = d.getDay() === 0 || d.getDay() === 6;
      var count = Math.floor(rng() * (weekend ? 4 : 3));
      for (var i = 0; i < count; i++) {
        var cid = expenseIds[Math.floor(rng() * expenseIds.length)];
        var range = amounts[cid] || [100, 2000];
        var value = range[0] + rng() * (range[1] - range[0]);
        var pool = notes[cid] || ['Expense'];
        txns.push({
          id: uid() + back + '' + i,
          type: 'expense',
          amount: round2(value),
          categoryId: cid,
          date: isoDay(d),
          note: pool[Math.floor(rng() * pool.length)],
          method: methods[Math.floor(rng() * methods.length)]
        });
      }
    }

    /* Salary, rent and subscriptions are NOT hard-coded here — they are seeded
       as recurring rules below and generated by runRecurring(). One engine,
       one code path, and the demo shows the feature actually working. */
    function nthOfMonth(monthsBack, day) {
      var base = new Date(todayDate.getFullYear(), todayDate.getMonth() - monthsBack, 1);
      var last = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
      return isoDay(new Date(base.getFullYear(), base.getMonth(), Math.min(day, last)));
    }

    var recurring = [
      { id: 'rec-salary', type: 'income', amount: 85000, categoryId: 'salary', note: 'Monthly salary', method: 'netbanking', frequency: 'monthly', dayOfMonth: 1, nextDate: nthOfMonth(3, 1), active: true },
      { id: 'rec-rent', type: 'expense', amount: 18000, categoryId: 'housing', note: 'Apartment rent', method: 'netbanking', frequency: 'monthly', dayOfMonth: 3, nextDate: nthOfMonth(3, 3), active: true },
      { id: 'rec-broadband', type: 'expense', amount: 999, categoryId: 'bills', note: 'Broadband bill', method: 'upi', frequency: 'monthly', dayOfMonth: 5, nextDate: nthOfMonth(3, 5), active: true },
      { id: 'rec-gym', type: 'expense', amount: 1499, categoryId: 'health', note: 'Gym membership', method: 'card', frequency: 'monthly', dayOfMonth: 7, nextDate: nthOfMonth(3, 7), active: true },
      { id: 'rec-streaming', type: 'expense', amount: 649, categoryId: 'bills', note: 'Streaming subscription', method: 'card', frequency: 'monthly', dayOfMonth: 10, nextDate: nthOfMonth(3, 10), active: true },
      { id: 'rec-retainer', type: 'income', amount: 18000, categoryId: 'freelance', note: 'Client retainer', method: 'netbanking', frequency: 'monthly', dayOfMonth: 12, nextDate: nthOfMonth(3, 12), active: true }
    ];

    var goals = [
      { id: 'goal-emergency', name: 'Emergency fund', target: 300000, saved: 172000, icon: 'shield', color: '#22c55e', deadline: null, createdAt: isoDay(todayDate) },
      { id: 'goal-goa', name: 'Goa trip', target: 60000, saved: 21500, icon: 'plane', color: '#06b6d4', deadline: shiftMonth(currentMonthKey(), 3) + '-15', createdAt: isoDay(todayDate) },
      { id: 'goal-laptop', name: 'New laptop', target: 120000, saved: 46000, icon: 'laptop', color: '#8b5cf6', deadline: null, createdAt: isoDay(todayDate) }
    ];

    return {
      version: SCHEMA_VERSION,
      settings: {
        currency: 'INR',
        theme: 'dark',
        monthlyBudget: DEFAULT_MONTHLY_BUDGET,
        userName: '',
        /* False until the first-run walkthrough has been seen or skipped. */
        tourSeen: false
      },
      categories: DEFAULT_CATEGORIES.map(function (c) { return Object.assign({}, c); }),
      budgets: Object.assign({}, DEFAULT_BUDGETS),
      goals: goals,
      recurring: recurring,
      transactions: txns.sort(function (a, b) { return a.date < b.date ? -1 : 1; })
    };
  }

  function emptyState() {
    return {
      version: SCHEMA_VERSION,
      settings: {
        currency: 'INR',
        theme: 'dark',
        monthlyBudget: DEFAULT_MONTHLY_BUDGET,
        userName: '',
        /* False until the first-run walkthrough has been seen or skipped. */
        tourSeen: false
      },
      categories: DEFAULT_CATEGORIES.map(function (c) { return Object.assign({}, c); }),
      budgets: Object.assign({}, DEFAULT_BUDGETS),
      goals: [],
      recurring: [],
      transactions: []
    };
  }

  /* ------------------------------------------------------------ persistence */
  var state = null;
  var dbTimer = null;

  function load() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        state = buildSeed();
        runRecurring();
        save();
        return state;
      }
      state = normalize(JSON.parse(raw));
    } catch (err) {
      state = buildSeed();
    }
    return state;
  }

  function normalize(data) {
    var base = emptyState();
    if (!data || typeof data !== 'object') return base;
    base.settings = Object.assign(base.settings, data.settings || {});
    if (Array.isArray(data.categories) && data.categories.length) {
      base.categories = data.categories;
    }
    base.budgets = Object.assign({}, data.budgets || {});
    base.goals = (Array.isArray(data.goals) ? data.goals : []).filter(function (g) {
      return g && g.id && g.name;
    }).map(function (g) {
      return {
        id: g.id,
        name: g.name,
        target: round2(Math.abs(Number(g.target) || 0)),
        saved: round2(Math.abs(Number(g.saved) || 0)),
        icon: g.icon || 'target',
        color: g.color || '#3b82f6',
        deadline: g.deadline || null,
        createdAt: g.createdAt || today()
      };
    });
    base.recurring = (Array.isArray(data.recurring) ? data.recurring : []).filter(function (r) {
      return r && r.id && r.amount && r.categoryId && r.nextDate;
    });
    base.transactions = (Array.isArray(data.transactions) ? data.transactions : []).filter(function (t) {
      return t && typeof t.amount === 'number' && t.date && t.categoryId;
    });
    return base;
  }

  /* Writes the synchronous localStorage mirror, then schedules the durable
     IndexedDB write. Reads never wait on either. */
  function save() {
    writeCache();
    scheduleDbWrite();
  }

  function writeCache() {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      /* Storage full or blocked (private mode): the session still works in memory. */
    }
  }

  function scheduleDbWrite() {
    if (!global.Db || typeof global.Db.writeState !== 'function') return;
    clearTimeout(dbTimer);
    dbTimer = setTimeout(persistNow, DB_WRITE_DEBOUNCE);
  }

  function persistNow() {
    clearTimeout(dbTimer);
    dbTimer = null;
    if (!global.Db || typeof global.Db.writeState !== 'function') return Promise.resolve(false);
    return global.Db.writeState(state);
  }

  /* Async boot step: adopt the IndexedDB snapshot when it has data, otherwise
     migrate the freshly seeded state into the database. `done(didChange)` lets
     the app repaint once the real data has landed. */
  function hydrate(done) {
    done = done || function () {};
    if (!global.Db || typeof global.Db.readState !== 'function' || !global.Db.supported()) {
      done(false);
      return;
    }
    global.Db.readState().then(function (snapshot) {
      if (!snapshot) { done(false); return; }
      if (snapshot.empty) {
        var postedOnMigrate = runRecurring();
        persistNow();
        done(postedOnMigrate > 0);
        return;
      }
      state = normalize({
        settings: snapshot.settings || {},
        categories: snapshot.categories,
        budgets: snapshot.budgets,
        goals: snapshot.goals,
        recurring: snapshot.recurring,
        transactions: snapshot.transactions
      });
      writeCache();
      var posted = runRecurring();
      if (posted) persistNow();
      done(true);
    })['catch'](function () { done(false); });
  }

  function getState() {
    if (!state) load();
    return state;
  }

  function mode() {
    if (global.Db && typeof global.Db.mode === 'function') return global.Db.mode();
    return 'localStorage';
  }

  function schema() {
    var engine = mode();
    return {
      engine: engine,
      name: engine === 'IndexedDB' ? global.Db.DB_NAME : STORAGE_KEY,
      version: engine === 'IndexedDB' ? global.Db.DB_VERSION : SCHEMA_VERSION,
      stores: engine === 'IndexedDB' ? global.Db.STORES.map(function (s) { return s.name; }) : ['settings', 'categories', 'budgets', 'goals', 'recurring', 'transactions']
    };
  }

  function flush() {
    return persistNow();
  }

  /* ---------------------------------------------------------------- lookups */
  function categories(type) {
    var all = getState().categories;
    if (!type) return all;
    return all.filter(function (c) { return c.type === type; });
  }

  function category(id) {
    var all = getState().categories;
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === id) return all[i];
    }
    return { id: id, name: 'Uncategorised', type: 'expense', icon: 'dots', color: '#64748b' };
  }

  function currency() {
    var code = getState().settings.currency;
    for (var i = 0; i < CURRENCIES.length; i++) {
      if (CURRENCIES[i].code === code) return CURRENCIES[i];
    }
    return CURRENCIES[0];
  }

  function methodLabel(id) {
    for (var i = 0; i < PAYMENT_METHODS.length; i++) {
      if (PAYMENT_METHODS[i].id === id) return PAYMENT_METHODS[i].label;
    }
    return 'UPI';
  }

  function transactions() {
    return getState().transactions;
  }

  function inMonth(key) {
    return transactions().filter(function (t) { return monthKeyOf(t.date) === key; });
  }

  /* ------------------------------------------------------------------- CRUD */
  function sortByDate(list) {
    list.sort(function (a, b) {
      if (a.date === b.date) return a.id < b.id ? -1 : 1;
      return a.date < b.date ? -1 : 1;
    });
    return list;
  }

  function addTransaction(tx) {
    var record = {
      id: uid(),
      type: tx.type === 'income' ? 'income' : 'expense',
      amount: round2(Math.abs(Number(tx.amount))),
      categoryId: tx.categoryId,
      date: tx.date || today(),
      note: (tx.note || '').trim(),
      method: tx.method || 'upi'
    };
    getState().transactions.push(record);
    sortByDate(getState().transactions);
    save();
    return record;
  }

  function updateTransaction(id, patch) {
    var list = getState().transactions;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        var next = Object.assign({}, list[i], patch);
        next.amount = round2(Math.abs(Number(next.amount)));
        list[i] = next;
        sortByDate(list);
        save();
        return next;
      }
    }
    return null;
  }

  function removeTransaction(id) {
    var list = getState().transactions;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        var removed = list[i];
        list.splice(i, 1);
        save();
        return removed;
      }
    }
    return null;
  }

  function restoreTransaction(tx) {
    getState().transactions.push(tx);
    sortByDate(getState().transactions);
    save();
    return tx;
  }

  function updateSettings(patch) {
    Object.assign(getState().settings, patch);
    save();
    return getState().settings;
  }

  function setBudget(categoryId, amount) {
    var value = round2(Number(amount) || 0);
    if (value > 0) getState().budgets[categoryId] = value;
    else delete getState().budgets[categoryId];
    save();
    return getState().budgets;
  }

  function budgets() {
    return getState().budgets;
  }

  /* ------------------------------------------------------- savings goals */
  function goals() {
    return getState().goals;
  }

  function addGoal(goal) {
    var record = {
      id: uid('g'),
      name: String(goal.name || '').trim() || 'Savings goal',
      target: round2(Math.abs(Number(goal.target) || 0)),
      saved: round2(Math.abs(Number(goal.saved) || 0)),
      icon: goal.icon || 'target',
      color: goal.color || '#3b82f6',
      deadline: goal.deadline || null,
      createdAt: today()
    };
    getState().goals.push(record);
    save();
    return record;
  }

  function updateGoal(id, patch) {
    var list = getState().goals;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        var next = Object.assign({}, list[i], patch);
        next.target = round2(Math.abs(Number(next.target) || 0));
        next.saved = round2(Math.max(0, Number(next.saved) || 0));
        list[i] = next;
        save();
        return next;
      }
    }
    return null;
  }

  /* Adds to a goal without ever going below zero. */
  function contributeGoal(id, amount) {
    var list = getState().goals;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        list[i].saved = round2(Math.max(0, list[i].saved + (Number(amount) || 0)));
        save();
        return list[i];
      }
    }
    return null;
  }

  function removeGoal(id) {
    var list = getState().goals;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        var removed = list[i];
        list.splice(i, 1);
        save();
        return removed;
      }
    }
    return null;
  }

  function goalProgress(goal) {
    var ratio = goal.target > 0 ? Math.min(1, goal.saved / goal.target) : 0;
    return {
      ratio: ratio,
      remaining: round2(Math.max(0, goal.target - goal.saved)),
      complete: goal.target > 0 && goal.saved >= goal.target
    };
  }

  function goalsSummary() {
    var list = goals();
    var target = 0;
    var saved = 0;
    list.forEach(function (g) {
      target += g.target;
      saved += Math.min(g.saved, g.target);
    });
    return {
      count: list.length,
      target: round2(target),
      saved: round2(saved),
      ratio: target > 0 ? saved / target : 0,
      complete: list.filter(function (g) { return g.target > 0 && g.saved >= g.target; }).length
    };
  }

  /* ---------------------------------------------------- recurring rules */
  function recurring() {
    return getState().recurring;
  }

  function addRecurring(rule) {
    var frequency = rule.frequency === 'weekly' ? 'weekly' : 'monthly';
    var anchor = rule.nextDate || today();
    var record = {
      id: uid('r'),
      type: rule.type === 'income' ? 'income' : 'expense',
      amount: round2(Math.abs(Number(rule.amount) || 0)),
      categoryId: rule.categoryId,
      note: String(rule.note || '').trim(),
      method: rule.method || 'upi',
      frequency: frequency,
      dayOfMonth: frequency === 'monthly' ? Number(anchor.slice(8, 10)) : null,
      nextDate: anchor,
      active: rule.active !== false
    };
    getState().recurring.push(record);
    save();
    return record;
  }

  function updateRecurring(id, patch) {
    var list = getState().recurring;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        var next = Object.assign({}, list[i], patch);
        if (next.amount != null) next.amount = round2(Math.abs(Number(next.amount) || 0));
        if (next.frequency === 'monthly' && next.nextDate) next.dayOfMonth = Number(next.nextDate.slice(8, 10));
        list[i] = next;
        save();
        return next;
      }
    }
    return null;
  }

  function removeRecurring(id) {
    var list = getState().recurring;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        var removed = list[i];
        list.splice(i, 1);
        save();
        return removed;
      }
    }
    return null;
  }

  function advanceDate(iso, frequency) {
    return frequency === 'weekly' ? addDays(iso, 7) : addMonthsClamped(iso, 1);
  }

  /* Posts every occurrence that has come due, then moves each rule forward.
     The loop guard stops a badly-backed-up rule from flooding the ledger. */
  function runRecurring() {
    var s = getState();
    var todayIso = today();
    var posted = 0;

    (s.recurring || []).forEach(function (rule) {
      if (!rule.active) return;
      var guard = 0;
      var next = rule.nextDate;
      while (next && next <= todayIso && guard < 60) {
        s.transactions.push({
          id: uid(),
          type: rule.type === 'income' ? 'income' : 'expense',
          amount: round2(Math.abs(Number(rule.amount) || 0)),
          categoryId: rule.categoryId,
          date: next,
          note: rule.note || '',
          method: rule.method || 'upi',
          auto: true,
          ruleId: rule.id
        });
        posted++;
        next = advanceDate(next, rule.frequency);
        guard++;
      }
      rule.nextDate = next;
    });

    if (posted) {
      sortByDate(s.transactions);
      save();
    }
    return posted;
  }

  function dueRecurring() {
    var todayIso = today();
    return (getState().recurring || []).filter(function (r) {
      return r.active && r.nextDate && r.nextDate <= todayIso;
    });
  }

  function nextRecurring() {
    var soonest = null;
    (getState().recurring || []).forEach(function (r) {
      if (!r.active || !r.nextDate) return;
      if (!soonest || r.nextDate < soonest.nextDate) soonest = r;
    });
    return soonest;
  }

  /* -------------------------------------------------------------- selectors */
  function monthTotals(key) {
    var list = inMonth(key);
    var expense = 0;
    var income = 0;
    list.forEach(function (t) {
      if (t.type === 'income') income += t.amount;
      else expense += t.amount;
    });
    return {
      key: key,
      count: list.length,
      expense: round2(expense),
      income: round2(income),
      net: round2(income - expense)
    };
  }

  function monthTransactions(key, type) {
    var list = inMonth(key);
    if (type && type !== 'all') {
      list = list.filter(function (t) { return t.type === type; });
    }
    return list.slice().sort(function (a, b) {
      if (a.date === b.date) return a.id < b.id ? 1 : -1;
      return a.date < b.date ? 1 : -1;
    });
  }

  function categoryTotals(key, type) {
    var list = inMonth(key).filter(function (t) { return t.type === type; });
    var map = {};
    list.forEach(function (t) {
      map[t.categoryId] = (map[t.categoryId] || 0) + t.amount;
    });
    var total = 0;
    var rows = Object.keys(map).map(function (cid) {
      total += map[cid];
      return { category: category(cid), total: round2(map[cid]), count: 0 };
    });
    rows.forEach(function (row) {
      row.share = total > 0 ? row.total / total : 0;
    });
    rows.sort(function (a, b) { return b.total - a.total; });
    return { rows: rows, total: round2(total) };
  }

  /* Cumulative spend for each day of the month — feeds the trend area chart. */
  function dailyTrend(key, type) {
    var total = daysInMonth(key);
    var todayIso = today();
    var perDay = new Array(total + 1).join('0').split('').map(function () { return 0; });
    inMonth(key).forEach(function (t) {
      if (type && t.type !== type) return;
      var day = Number(t.date.slice(8, 10));
      perDay[day - 1] += t.amount;
    });
    var points = [];
    var running = 0;
    var lastDay = total;
    if (key === currentMonthKey()) lastDay = Number(todayIso.slice(8, 10));
    for (var i = 0; i < lastDay; i++) {
      running += perDay[i];
      points.push({ day: i + 1, amount: round2(perDay[i]), cumulative: round2(running) });
    }
    return { points: points, total: round2(running), daysElapsed: lastDay, daysInMonth: total };
  }

  /* Expense / income per month for the last n months — feeds the comparison bars. */
  function monthlySeries(n, endKey) {
    var end = endKey || currentMonthKey();
    var out = [];
    for (var i = n - 1; i >= 0; i--) {
      var key = shiftMonth(end, -i);
      var t = monthTotals(key);
      out.push({
        key: key,
        label: monthShortLabel(key),
        expense: t.expense,
        income: t.income,
        net: t.net
      });
    }
    return out;
  }

  function budgetStatus(key) {
    var cfg = getState().budgets;
    var spent = {};
    inMonth(key).forEach(function (t) {
      if (t.type !== 'expense') return;
      spent[t.categoryId] = (spent[t.categoryId] || 0) + t.amount;
    });
    var rows = Object.keys(cfg).map(function (cid) {
      var budget = cfg[cid];
      var used = round2(spent[cid] || 0);
      var ratio = budget > 0 ? used / budget : 0;
      var stateLabel = 'ok';
      if (ratio > 1) stateLabel = 'over';
      else if (ratio >= 0.8) stateLabel = 'warning';
      return {
        category: category(cid),
        budget: round2(budget),
        spent: used,
        remaining: round2(budget - used),
        ratio: ratio,
        state: stateLabel
      };
    });
    rows.sort(function (a, b) { return b.ratio - a.ratio; });
    var totalBudget = rows.reduce(function (s, r) { return s + r.budget; }, 0);
    var totalSpent = rows.reduce(function (s, r) { return s + r.spent; }, 0);
    return {
      rows: rows,
      totalBudget: round2(totalBudget),
      totalSpent: round2(totalSpent),
      remaining: round2(totalBudget - totalSpent),
      ratio: totalBudget > 0 ? totalSpent / totalBudget : 0,
      over: rows.filter(function (r) { return r.state === 'over'; }).length,
      warning: rows.filter(function (r) { return r.state === 'warning'; }).length
    };
  }

  function topNotes(key, type, limit) {
    var map = {};
    inMonth(key).forEach(function (t) {
      if (type && t.type !== type) return;
      var label = t.note || category(t.categoryId).name;
      if (!map[label]) map[label] = { label: label, total: 0, count: 0 };
      map[label].total += t.amount;
      map[label].count += 1;
    });
    return Object.keys(map)
      .map(function (k) {
        map[k].total = round2(map[k].total);
        return map[k];
      })
      .sort(function (a, b) { return b.total - a.total; })
      .slice(0, limit || 5);
  }

  function availableMonths() {
    var set = {};
    transactions().forEach(function (t) { set[monthKeyOf(t.date)] = true; });
    set[currentMonthKey()] = true;
    return Object.keys(set).sort().reverse();
  }

  function matches(t, q) {
    var c = category(t.categoryId);
    return (
      (t.note || '').toLowerCase().indexOf(q) !== -1 ||
      c.name.toLowerCase().indexOf(q) !== -1 ||
      methodLabel(t.method).toLowerCase().indexOf(q) !== -1 ||
      String(t.amount).indexOf(q) !== -1
    );
  }

  function search(key, query) {
    var q = String(query || '').trim().toLowerCase();
    var list = monthTransactions(key);
    if (!q) return list;
    return list.filter(function (t) { return matches(t, q); });
  }

  /* Global search: every month, not just the one on screen (FR-14). */
  function searchAll(query) {
    var q = String(query || '').trim().toLowerCase();
    var list = transactions().slice().sort(function (a, b) {
      if (a.date === b.date) return a.id < b.id ? 1 : -1;
      return a.date < b.date ? 1 : -1;
    });
    if (!q) return list;
    return list.filter(function (t) { return matches(t, q); });
  }

  /* ------------------------------------------------------------- formatting */
  function money(value, opts) {
    opts = opts || {};
    var cur = currency();
    var abs = Math.abs(Number(value) || 0);
    var fractionless = cur.code === 'JPY';
    var digits = fractionless ? 0 : (abs >= 1000 || opts.zeroDecimals ? 0 : 2);
    var body = abs.toLocaleString(cur.locale, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    });
    var sign = Number(value) < 0 ? '-' : opts.signed && Number(value) > 0 ? '+' : '';
    return sign + cur.symbol + body;
  }

  /* Compact form for tight UI (stat cards, quick-add chips, chart axes). Rupees
     use lakh/crore, not thousands, and the symbol is always carried so a bare
     "2.5 L" can never be mistaken for a plain number. */
  function moneyCompact(value) {
    var cur = currency();
    var n = Number(value) || 0;
    var abs = Math.abs(n);
    var sign = n < 0 ? '-' : '';
    function trim(txt) { return txt.replace(/\.0$/, ''); }
    if (cur.code === 'INR') {
      if (abs >= 10000000) return sign + cur.symbol + trim((abs / 10000000).toFixed(1)) + ' Cr';
      if (abs >= 100000) return sign + cur.symbol + trim((abs / 100000).toFixed(1)) + ' L';
      if (abs >= 1000) return sign + cur.symbol + trim((abs / 1000).toFixed(1)) + 'k';
      return sign + cur.symbol + String(Math.round(abs));
    }
    if (abs >= 10000) return sign + cur.symbol + trim((abs / 1000).toFixed(abs >= 100000 ? 0 : 1)) + 'k';
    return sign + cur.symbol + String(Math.round(abs));
  }

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function monthLabel(key, style) {
    var parts = key.split('-');
    var m = MONTHS[Number(parts[1]) - 1];
    if (style === 'short') return m.slice(0, 3);
    return m + ' ' + parts[0];
  }

  function monthShortLabel(key) {
    return monthLabel(key, 'short');
  }

  function dayLabel(iso) {
    var parts = iso.split('-');
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    var todayIso = today();
    var yesterday = isoDay(new Date(Date.now() - 86400000));
    if (iso === todayIso) return 'Today';
    if (iso === yesterday) return 'Yesterday';
    return d.toLocaleDateString(currency().locale, { weekday: 'short', month: 'short', day: 'numeric' });
  }

  function fullDayLabel(iso) {
    var parts = iso.split('-');
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString(currency().locale, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  }

  function dateLabel(iso) {
    if (!iso) return '—';
    var parts = iso.split('-');
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString(currency().locale, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function relativeDays(iso) {
    if (!iso) return '';
    var target = new Date(iso + 'T00:00:00');
    var now = new Date(today() + 'T00:00:00');
    var days = Math.round((target - now) / 86400000);
    if (days === 0) return 'today';
    if (days === 1) return 'tomorrow';
    if (days < 0) return Math.abs(days) + ' day' + (Math.abs(days) === 1 ? '' : 's') + ' ago';
    if (days < 31) return 'in ' + days + ' days';
    var months = Math.round(days / 30);
    return 'in ' + months + ' month' + (months === 1 ? '' : 's');
  }

  /* --------------------------------------------------------- import / export */
  function exportJson() {
    return JSON.stringify(getState(), null, 2);
  }

  function importJson(text) {
    state = normalize(JSON.parse(text));
    runRecurring();
    save();
    return state;
  }

  function csvCell(value) {
    var s = String(value == null ? '' : value);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function exportCsv() {
    var cur = currency();
    var rows = [['Date', 'Type', 'Category', 'Note', 'Method', 'Amount', 'Currency']];
    transactions()
      .slice()
      .sort(function (a, b) { return a.date < b.date ? -1 : 1; })
      .forEach(function (t) {
        rows.push([
          t.date,
          t.type,
          category(t.categoryId).name,
          t.note || '',
          methodLabel(t.method),
          (Math.round(t.amount * 100) / 100).toFixed(2),
          cur.code
        ]);
      });
    return rows.map(function (row) { return row.map(csvCell).join(','); }).join('\r\n');
  }

  function reset(kind) {
    state = kind === 'empty' ? emptyState() : buildSeed();
    if (kind !== 'empty') runRecurring();
    save();
    return state;
  }

  global.Store = {
    CURRENCIES: CURRENCIES,
    PAYMENT_METHODS: PAYMENT_METHODS,
    DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
    STORAGE_KEY: STORAGE_KEY,
    SCHEMA_VERSION: SCHEMA_VERSION,

    load: load,
    hydrate: hydrate,
    save: save,
    flush: flush,
    mode: mode,
    schema: schema,
    getState: getState,
    categories: categories,
    category: category,
    currency: currency,
    methodLabel: methodLabel,
    transactions: transactions,

    addTransaction: addTransaction,
    updateTransaction: updateTransaction,
    removeTransaction: removeTransaction,
    restoreTransaction: restoreTransaction,
    updateSettings: updateSettings,
    setBudget: setBudget,
    budgets: budgets,

    goals: goals,
    addGoal: addGoal,
    updateGoal: updateGoal,
    contributeGoal: contributeGoal,
    removeGoal: removeGoal,
    goalProgress: goalProgress,
    goalsSummary: goalsSummary,

    recurring: recurring,
    addRecurring: addRecurring,
    updateRecurring: updateRecurring,
    removeRecurring: removeRecurring,
    runRecurring: runRecurring,
    dueRecurring: dueRecurring,
    nextRecurring: nextRecurring,

    monthTotals: monthTotals,
    monthTransactions: monthTransactions,
    categoryTotals: categoryTotals,
    dailyTrend: dailyTrend,
    monthlySeries: monthlySeries,
    budgetStatus: budgetStatus,
    topNotes: topNotes,
    availableMonths: availableMonths,
    search: search,
    searchAll: searchAll,

    money: money,
    moneyCompact: moneyCompact,
    monthLabel: monthLabel,
    dayLabel: dayLabel,
    fullDayLabel: fullDayLabel,
    dateLabel: dateLabel,
    relativeDays: relativeDays,

    exportJson: exportJson,
    importJson: importJson,
    exportCsv: exportCsv,
    reset: reset,

    isoDay: isoDay,
    today: today,
    monthKeyOf: monthKeyOf,
    currentMonthKey: currentMonthKey,
    shiftMonth: shiftMonth,
    daysInMonth: daysInMonth,
    addMonthsClamped: addMonthsClamped,
    addDays: addDays,
    round2: round2,
    uid: uid
  };
})(window);

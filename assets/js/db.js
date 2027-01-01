/* ==========================================================================
   Spendly — database layer
   IndexedDB is the system of record. Object stores, keys and indexes are
   documented in docs/PRD.md (ERD + schema) and docs/REQUIREMENTS.md (DR-xx).

   Environments without IndexedDB (jsdom, some file:// origins, private mode)
   fall back to the localStorage cache in store.js — the app keeps working,
   Store.mode() reports which engine is live, and Settings surfaces it.
   ========================================================================== */
(function (global) {
  'use strict';

  var DB_NAME = 'spendly';
  var DB_VERSION = 1;

  /* Store definitions. `keyPath` is the primary key; `indexes` are secondary
     lookups the app actually queries (month roll-ups, category drill-downs). */
  var STORES = [
    {
      name: 'transactions',
      keyPath: 'id',
      indexes: [
        { name: 'month', keyPath: 'month' },
        { name: 'date', keyPath: 'date' },
        { name: 'categoryId', keyPath: 'categoryId' },
        { name: 'type', keyPath: 'type' }
      ]
    },
    { name: 'categories', keyPath: 'id', indexes: [] },
    { name: 'budgets', keyPath: 'categoryId', indexes: [] },
    { name: 'goals', keyPath: 'id', indexes: [{ name: 'createdAt', keyPath: 'createdAt' }] },
    { name: 'recurring', keyPath: 'id', indexes: [{ name: 'nextDate', keyPath: 'nextDate' }] },
    { name: 'meta', keyPath: 'key', indexes: [] }
  ];

  var STORE_NAMES = STORES.map(function (s) { return s.name; });

  var openPromise = null;
  var liveDb = null;

  function supported() {
    try {
      return !!global.indexedDB;
    } catch (err) {
      return false;
    }
  }

  /* Which engine the running session actually uses. */
  function mode() {
    if (liveDb) return 'IndexedDB';
    return supported() ? 'IndexedDB' : 'localStorage';
  }

  function open() {
    if (!supported()) return Promise.resolve(null);
    if (openPromise) return openPromise;

    openPromise = new Promise(function (resolve) {
      var request;
      try {
        request = global.indexedDB.open(DB_NAME, DB_VERSION);
      } catch (err) {
        resolve(null);
        return;
      }

      request.onupgradeneeded = function () {
        var db = request.result;
        STORES.forEach(function (spec) {
          if (!db.objectStoreNames.contains(spec.name)) {
            var store = db.createObjectStore(spec.name, { keyPath: spec.keyPath });
            spec.indexes.forEach(function (idx) {
              store.createIndex(idx.name, idx.keyPath, { unique: false });
            });
          }
        });
      };

      request.onsuccess = function () {
        liveDb = request.result;
        /* A newer tab bumping the schema should not silently wedge this one. */
        liveDb.onversionchange = function () {
          try { liveDb.close(); } catch (err) { /* already closing */ }
          liveDb = null;
          openPromise = null;
        };
        resolve(liveDb);
      };

      request.onerror = function () { resolve(null); };
      request.onblocked = function () { resolve(null); };
    });

    return openPromise;
  }

  /* Reads every store in one readonly transaction and returns a plain object
     shaped like the in-memory state, so store.js can adopt it wholesale. */
  function readState() {
    return open().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        var result = {};
        var transaction;
        try {
          transaction = db.transaction(STORE_NAMES, 'readonly');
        } catch (err) {
          resolve(null);
          return;
        }

        STORE_NAMES.forEach(function (name) {
          var request = transaction.objectStore(name).getAll();
          request.onsuccess = function () { result[name] = request.result || []; };
        });

        transaction.oncomplete = function () {
          var settings = null;
          (result.meta || []).forEach(function (row) {
            if (row && row.key === 'settings') settings = row.value;
          });

          var budgets = {};
          (result.budgets || []).forEach(function (row) {
            if (row && row.categoryId) budgets[row.categoryId] = row.amount;
          });

          var empty =
            !(result.transactions || []).length &&
            !(result.categories || []).length &&
            !settings;

          resolve({
            empty: empty,
            settings: settings || null,
            categories: result.categories || [],
            budgets: budgets,
            transactions: result.transactions || [],
            goals: result.goals || [],
            recurring: result.recurring || []
          });
        };

        transaction.onerror = function () { resolve(null); };
        transaction.onabort = function () { resolve(null); };
      });
    });
  }

  /* Full mirror write. The dataset is small (hundreds of rows), so replacing
     the contents of every store in one transaction is simpler and safer than
     diffing, and it keeps the whole snapshot atomic — no half-saved state. */
  function writeState(state) {
    return open().then(function (db) {
      if (!db || !state) return false;
      return new Promise(function (resolve) {
        var transaction;
        try {
          transaction = db.transaction(STORE_NAMES, 'readwrite');
        } catch (err) {
          resolve(false);
          return;
        }

        STORE_NAMES.forEach(function (name) { transaction.objectStore(name).clear(); });

        var txStore = transaction.objectStore('transactions');
        (state.transactions || []).forEach(function (row) {
          txStore.put(Object.assign({}, row, { month: String(row.date).slice(0, 7) }));
        });

        var catStore = transaction.objectStore('categories');
        (state.categories || []).forEach(function (row) { catStore.put(row); });

        var budgetStore = transaction.objectStore('budgets');
        Object.keys(state.budgets || {}).forEach(function (categoryId) {
          budgetStore.put({ categoryId: categoryId, amount: state.budgets[categoryId] });
        });

        var goalStore = transaction.objectStore('goals');
        (state.goals || []).forEach(function (row) { goalStore.put(row); });

        var recStore = transaction.objectStore('recurring');
        (state.recurring || []).forEach(function (row) { recStore.put(row); });

        var metaStore = transaction.objectStore('meta');
        metaStore.put({ key: 'settings', value: state.settings || {} });
        metaStore.put({ key: 'schemaVersion', value: DB_VERSION });
        metaStore.put({ key: 'updatedAt', value: new Date().toISOString() });

        transaction.oncomplete = function () { resolve(true); };
        transaction.onerror = function () { resolve(false); };
        transaction.onabort = function () { resolve(false); };
      });
    });
  }

  function clear() {
    return open().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        var transaction;
        try {
          transaction = db.transaction(STORE_NAMES, 'readwrite');
        } catch (err) {
          resolve(false);
          return;
        }
        STORE_NAMES.forEach(function (name) { transaction.objectStore(name).clear(); });
        transaction.oncomplete = function () { resolve(true); };
        transaction.onerror = function () { resolve(false); };
        transaction.onabort = function () { resolve(false); };
      });
    });
  }

  global.Db = {
    DB_NAME: DB_NAME,
    DB_VERSION: DB_VERSION,
    STORES: STORES,
    supported: supported,
    mode: mode,
    open: open,
    readState: readState,
    writeState: writeState,
    clear: clear
  };
})(window);

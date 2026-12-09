/**
 * Persistencia doble (IndexedDB + localStorage) + respaldo JSON/CSV.
 * Prioriza la durabilidad de datos en navegadores móviles.
 */
(function (global) {
  'use strict';

  const DB_NAME = 'deudas_co_db';
  const DB_VERSION = 1;
  const STORE_NAME = 'app_state';
  const STATE_KEY = 'main';
  const LS_KEY = 'deudas_co_state_v1';

  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    if (!('indexedDB' in global)) {
      return Promise.resolve(null);
    }
    dbPromise = new Promise((resolve) => {
      try {
        const req = global.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (event) => {
          const db = event.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
    return dbPromise;
  }

  function readFromLocalStorage() {
    try {
      const raw = global.localStorage.getItem(LS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function writeToLocalStorage(state) {
    try {
      global.localStorage.setItem(LS_KEY, JSON.stringify(state));
      return true;
    } catch (_) {
      return false;
    }
  }

  async function readFromIdb() {
    const db = await openDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(STATE_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
  }

  async function writeToIdb(state) {
    const db = await openDb();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put(state, STATE_KEY);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) {
        resolve(false);
      }
    });
  }

  async function requestPersistence() {
    try {
      if (navigator.storage && navigator.storage.persist) {
        return await navigator.storage.persist();
      }
    } catch (_) {
      // Ignorado si el navegador no lo soporta
    }
    return false;
  }

  async function loadState() {
    const [idbState, lsState] = await Promise.all([readFromIdb(), Promise.resolve(readFromLocalStorage())]);

    if (idbState && lsState) {
      const idbTime = Date.parse(idbState.updatedAt || 0) || 0;
      const lsTime = Date.parse(lsState.updatedAt || 0) || 0;
      return lsTime > idbTime ? lsState : idbState;
    }
    return idbState || lsState || null;
  }

  async function saveState(state) {
    state.updatedAt = new Date().toISOString();
    const lsOk = writeToLocalStorage(state);
    const idbOk = await writeToIdb(state);
    return { ok: lsOk || idbOk, lsOk, idbOk, updatedAt: state.updatedAt };
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportBackupJson(state, todayStr) {
    const payload = JSON.stringify(state, null, 2);
    downloadFile(`respaldo-deudas-${todayStr}.json`, payload, 'application/json;charset=utf-8');
  }

  function exportLogsCsv(state, todayStr) {
    const debtMap = new Map((state.debts || []).map((d) => [d.id, d.name]));
    const header = ['Fecha', 'Monto_COP', 'Tipo', 'Deuda', 'Cuenta_En_Mes', 'Nota', 'Registrado_En'];
    const escapeCsv = (val) => {
      const str = String(val == null ? '' : val);
      return `"${str.replace(/"/g, '""')}"`;
    };
    const rows = (state.payments || [])
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((p) => [
        p.date,
        p.amount,
        p.kind || 'daily_abono',
        p.debtId ? (debtMap.get(p.debtId) || 'Deuda') : 'Fondo mensual',
        p.countsTowardMonthlyPool === false ? 'No' : 'Si',
        p.note || '',
        p.createdAt || ''
      ].map(escapeCsv).join(','));

    const csv = '\uFEFF' + [header.join(','), ...rows].join('\n');
    downloadFile(`abonos-deudas-${todayStr}.csv`, csv, 'text/csv;charset=utf-8');
  }

  global.DeudasStorage = {
    loadState,
    saveState,
    requestPersistence,
    exportBackupJson,
    exportLogsCsv
  };
})(window);

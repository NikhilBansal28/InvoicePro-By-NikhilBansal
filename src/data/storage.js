/**
 * Persistence. One versioned JSON document in Web Storage, behind a small
 * repository so the rest of the app never touches localStorage directly and
 * the tests can run against an in-memory store.
 */
import { DEFAULT_SETTINGS } from '../domain/model.js';

export const STORAGE_KEY = 'invoicepro:data';
export const SCHEMA_VERSION = 1;

export function emptyState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: { ...DEFAULT_SETTINGS, business: { ...DEFAULT_SETTINGS.business } },
    clients: [],
    invoices: [],
  };
}

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Bring stored or imported data to the current shape. Unknown or damaged parts
 * fall back to defaults instead of breaking the app; data written by a newer
 * version is refused, because guessing at its shape could destroy it.
 */
export function migrate(raw) {
  if (!isRecord(raw)) return emptyState();
  const version = Number(raw.schemaVersion) || 1;
  if (version > SCHEMA_VERSION) {
    throw new Error(`This data was saved by a newer version of InvoicePro (schema ${version}).`);
  }
  const base = emptyState();
  const settings = isRecord(raw.settings) ? raw.settings : {};
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: {
      ...base.settings,
      ...settings,
      business: { ...base.settings.business, ...(isRecord(settings.business) ? settings.business : {}) },
    },
    clients: Array.isArray(raw.clients) ? raw.clients.filter((c) => isRecord(c) && typeof c.id === 'string') : [],
    invoices: Array.isArray(raw.invoices)
      ? raw.invoices.filter((inv) => isRecord(inv) && typeof inv.id === 'string' && Array.isArray(inv.items))
      : [],
  };
}

/** A Storage-compatible object held in memory: for tests and for browsers that block storage. */
export function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

/**
 * @param {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>} storage
 * @param {string} [key]
 */
export function createRepository(storage, key = STORAGE_KEY) {
  let state = emptyState();
  /**
   * Set when stored data could not be read. While it is set the repository is
   * read-only, so data the app does not understand is never overwritten; the
   * user has to choose to restore a backup or start again.
   */
  let loadError = null;
  let unreadable = null;
  const listeners = new Set();

  try {
    const text = storage.getItem(key);
    if (text) {
      unreadable = text;
      state = migrate(JSON.parse(text));
      unreadable = null;
    }
  } catch (error) {
    loadError = error instanceof Error ? error : new Error(String(error));
  }

  /** @returns {{ok: true} | {ok: false, error: Error}} */
  function commit(next, { force = false } = {}) {
    if (loadError && !force) return { ok: false, error: loadError };
    try {
      storage.setItem(key, JSON.stringify(next));
    } catch (error) {
      // Usually the storage quota: keep the previous state so memory and disk agree.
      return { ok: false, error: error instanceof Error ? error : new Error(String(error)) };
    }
    state = next;
    loadError = null;
    unreadable = null;
    listeners.forEach((listener) => listener(state));
    return { ok: true };
  }

  const upsert = (list, record) => (list.some((r) => r.id === record.id)
    ? list.map((r) => (r.id === record.id ? record : r))
    : [...list, record]);

  return {
    get state() { return state; },
    get loadError() { return loadError; },
    /** The stored text that could not be read, so the user can save a copy before replacing it. */
    get unreadableData() { return unreadable; },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    getInvoice: (id) => state.invoices.find((inv) => inv.id === id),
    saveInvoice: (invoice) => commit({
      ...state, invoices: upsert(state.invoices, { ...invoice, updatedAt: new Date().toISOString() }),
    }),
    deleteInvoice: (id) => commit({ ...state, invoices: state.invoices.filter((inv) => inv.id !== id) }),
    saveClient: (client) => commit({ ...state, clients: upsert(state.clients, client) }),
    deleteClient: (id) => commit({ ...state, clients: state.clients.filter((c) => c.id !== id) }),
    saveSettings: (settings) => commit({ ...state, settings }),
    replaceAll: (next) => commit(migrate(next), { force: true }),
    clear: () => commit(emptyState(), { force: true }),
  };
}

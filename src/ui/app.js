/** Application shell: storage, hash routing, toasts, confirmations and the top navigation. */
import { exportBackup } from '../data/backup.js';
import { createRepository, memoryStorage } from '../data/storage.js';
import { todayISO } from '../domain/dates.js';
import { button, h } from './dom.js';
import { download } from './files.js';
import { clientsView } from './views/clients.js';
import { editorView } from './views/editor.js';
import { invoicesView } from './views/invoices.js';
import { settingsView } from './views/settings.js';

/** Use localStorage when the browser allows it, otherwise keep working in memory and say so. */
function openStorage() {
  try {
    const probe = 'invoicepro:probe';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return { storage: window.localStorage, persistent: true };
  } catch {
    return { storage: memoryStorage(), persistent: false };
  }
}

const { storage, persistent } = openStorage();
const repo = createRepository(storage);

const view = document.getElementById('view');
const notices = document.getElementById('notices');
const toasts = document.getElementById('toasts');
const dialog = /** @type {HTMLDialogElement} */ (document.getElementById('confirm'));

function toast(message, kind = 'info') {
  const node = h('div', { class: `toast toast--${kind}`, role: kind === 'error' ? 'alert' : 'status' }, message);
  toasts.append(node);
  setTimeout(() => node.remove(), kind === 'error' ? 7000 : 3500);
}

/** Ask before a destructive action. Resolves to true when confirmed. */
function confirm(message, { action = 'Delete', danger = true } = {}) {
  return new Promise((resolve) => {
    dialog.replaceChildren(
      h('p', { id: 'confirm-text' }, message),
      h('div', { class: 'dialog__actions' },
        button('Cancel', () => dialog.close('cancel')),
        button(action, () => dialog.close('ok'), { kind: danger ? 'danger' : 'primary' })));
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
    dialog.returnValue = 'cancel';
    dialog.showModal();
  });
}

/** Report a failed save in words the user can act on. */
function saved(result) {
  if (result.ok) return true;
  const full = result.error?.name === 'QuotaExceededError';
  toast(full ? 'Browser storage is full. Remove a logo or old invoices, then try again.' : `Could not save: ${result.error.message}`, 'error');
  return false;
}

const context = {
  repo, toast, confirm, saved,
  today: () => todayISO(),
  navigate: (path) => { window.location.hash = path; },
  /** Redraw the current view after its data changed. */
  refresh: () => render(),
};

const routes = [
  [/^\/invoices$/, () => invoicesView(context)],
  [/^\/invoices\/([\w-]+)$/, (id) => editorView(context, id)],
  [/^\/clients$/, () => clientsView(context)],
  [/^\/settings$/, () => settingsView(context)],
];

let leave = null;

function render() {
  const path = window.location.hash.slice(1) || '/invoices';
  leave?.();
  leave = null;
  let result;
  for (const [pattern, build] of routes) {
    const match = pattern.exec(path);
    if (match) { result = build(...match.slice(1)); break; }
  }
  result ??= { el: h('div', { class: 'empty' }, h('h1', null, 'Page not found'), h('a', { class: 'btn btn--primary', href: '#/invoices' }, 'Back to invoices')) };
  leave = result.leave ?? null;
  view.replaceChildren(result.el);
  for (const link of document.querySelectorAll('.nav a')) {
    if (path.startsWith(link.getAttribute('href').slice(1))) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
  view.focus({ preventScroll: true });
}

function renderNotices() {
  notices.replaceChildren();
  if (!persistent) {
    notices.append(h('div', { class: 'notice notice--warn', role: 'status' },
      'Your browser is blocking storage for this site, so nothing will be kept after you close this tab. Use Settings to export a backup.'));
  }
  if (repo.loadError) {
    notices.append(h('div', { class: 'notice notice--error', role: 'alert' },
      h('span', null, `Your saved data could not be read (${repo.loadError.message}) Nothing has been changed.`),
      button('Download a copy', () => download('invoicepro-unreadable-data.json', repo.unreadableData ?? '', 'application/json')),
      button('Start again', async () => {
        if (await confirm('Start again with empty data? Download a copy first if you may need the old data.', { action: 'Start again' })) {
          repo.clear();
          renderNotices();
          render();
        }
      }, { kind: 'danger' })));
  }
}

window.addEventListener('hashchange', render);
// Leaving the page mid-edit must not lose the last keystrokes.
window.addEventListener('pagehide', () => leave?.());
// Another tab changed the data: reload so this tab does not overwrite it with a stale copy.
window.addEventListener('storage', (event) => {
  if (event.storageArea !== storage) return;
  leave = null; // drop any pending save: this tab's copy is now the stale one
  window.location.reload();
});

document.getElementById('backup')?.addEventListener('click', () => {
  download(`invoicepro-backup-${todayISO()}.json`, exportBackup(repo.state), 'application/json');
});

renderNotices();
render();

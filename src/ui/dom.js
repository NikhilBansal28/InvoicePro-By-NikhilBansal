/**
 * Small DOM helpers. Elements are built with createElement and text nodes,
 * never by assigning HTML strings, so user-typed text cannot inject markup.
 */

let counter = 0;
export const nextId = (prefix = 'f') => `${prefix}${(counter += 1)}`;

/**
 * Create an element.
 * @param {string} tag
 * @param {Record<string, unknown> | null} [props] properties, attributes and `on*` listeners
 * @param {...(Node | string | number | null | undefined | false | Array<unknown>)} children
 * @returns {HTMLElement}
 */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = String(value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), /** @type {EventListener} */ (value));
    else if (key in el && key !== 'list') /** @type {any} */ (el)[key] = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false).map((c) => (c instanceof Node ? c : String(c))));
  return el;
}

export const getPath = (object, path) => path.split('.').reduce((value, key) => value?.[key], object);

export function setPath(object, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((node, key) => node[key], object);
  target[last] = value;
}

/** A text input bound to a field of the form's model through `data-path`. */
export function input(path, value, attrs = {}) {
  return h('input', { type: 'text', value: value ?? '', 'data-path': path, autocomplete: 'off', ...attrs });
}

export const decimalInput = (path, value, attrs = {}) => input(path, value, { inputMode: 'decimal', class: 'num', ...attrs });

export function textarea(path, value, attrs = {}) {
  return h('textarea', { value: value ?? '', 'data-path': path, rows: 3, ...attrs });
}

/** @param {Array<[string, string]>} options value and label pairs */
export function select(path, value, options, attrs = {}) {
  return h('select', { 'data-path': path, ...attrs },
    options.map(([optionValue, label]) => h('option', { value: optionValue, selected: optionValue === (value ?? '') }, label)));
}

/** A labelled control with room for a hint and an inline error. */
export function field(label, control, { hint, cls = '' } = {}) {
  if (!control.id) control.id = nextId();
  const error = h('p', { class: 'field__error', id: `${control.id}-error`, hidden: true });
  control.setAttribute('aria-describedby', error.id);
  return h('div', { class: `field ${cls}`.trim() },
    h('label', { for: control.id }, label), control, hint && h('p', { class: 'field__hint' }, hint), error);
}

/**
 * Mark invalid controls and show their messages.
 * @param {HTMLElement} root
 * @param {Record<string, string>} errors by data-path
 */
export function showFieldErrors(root, errors) {
  for (const control of root.querySelectorAll('[data-path]')) {
    const message = errors[/** @type {HTMLElement} */ (control).dataset.path];
    control.toggleAttribute('aria-invalid', Boolean(message));
    if (message) control.setAttribute('aria-invalid', 'true');
    const slot = control.id && root.querySelector(`#${CSS.escape(control.id)}-error`);
    if (slot) {
      slot.textContent = message ?? '';
      /** @type {HTMLElement} */ (slot).hidden = !message;
    }
  }
}

export function button(label, onclick, { kind = 'secondary', ...attrs } = {}) {
  return h('button', { type: 'button', class: `btn btn--${kind}`, onclick, ...attrs }, label);
}

export function badge(status) {
  const labels = { draft: 'Draft', unpaid: 'Unpaid', partial: 'Part paid', paid: 'Paid', overdue: 'Overdue' };
  return h('span', { class: `badge badge--${status}` }, labels[status] ?? status);
}

export function debounce(fn, ms) {
  let timer;
  const run = (...args) => { clearTimeout(timer); timer = setTimeout(() => { timer = undefined; fn(...args); }, ms); };
  /** Run now if a call is waiting. */
  run.flush = () => { if (timer !== undefined) { clearTimeout(timer); timer = undefined; fn(); } };
  return run;
}

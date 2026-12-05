// Shared bits of UI: favicons, inline rename, tiny signals.
import { html, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact-htm.js';
import { faviconUrl, hostname } from '../lib/url.js';

/** A minimal shared signal: const [v, set] = useSignal(sig). */
export function signal(initial) {
  let value = initial;
  const subs = new Set();
  return {
    get: () => value,
    set: (v) => { value = typeof v === 'function' ? v(value) : v; for (const fn of subs) fn(value); },
    subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn); },
  };
}

export function useSignal(sig) {
  const [v, set] = useState(sig.get());
  useEffect(() => {
    const off = sig.subscribe(set);
    set(sig.get()); // catch changes made between render and subscribe
    return off;
  }, [sig]);
  return [v, sig.set];
}

/** Which row is being renamed: 'node:<id>' | 'group:<id>' | 'space:<id>' | null */
export const editingSig = signal(null);

const failed = new Set();

export function Favicon({ url, size = 16, loading = false, emoji }) {
  const [broken, setBroken] = useState(false);
  if (emoji) return html`<span class="favicon emoji" style=${`--s:${size}px`}>${emoji}</span>`;
  if (loading) return html`<span class="favicon spinner" style=${`--s:${size}px`} aria-hidden="true"></span>`;
  const src = url ? faviconUrl(url, size >= 20 ? 64 : 32) : '';
  if (!src || broken || failed.has(src)) {
    const letter = (hostname(url || '') || '?').charAt(0).toUpperCase();
    return html`<span class="favicon letter" style=${`--s:${size}px`} aria-hidden="true">${letter}</span>`;
  }
  return html`<img class="favicon" src=${src} width=${size} height=${size} style=${`--s:${size}px`} alt="" draggable="false"
    onError=${() => { failed.add(src); setBroken(true); }} />`;
}

/** Text that turns into an input while editing. */
export function EditableText({ editKey, value, placeholder, onSave, class: cls = '' }) {
  const [editing, setEditing] = useSignal(editingSig);
  const ref = useRef(null);
  const isEditing = editing === editKey;

  useLayoutEffect(() => {
    if (isEditing && ref.current) { ref.current.focus(); ref.current.select(); }
  }, [isEditing]);
  if (!isEditing) return html`<span class=${`label ${cls}`}>${value || placeholder}</span>`;
  const finish = (save) => {

    if (save) onSave(ref.current.value);
    setEditing(null);
  };
  return html`<input ref=${ref} class=${`rename ${cls}`} defaultValue=${value} placeholder=${placeholder} aria-label="Name"
    onClick=${(e) => e.stopPropagation()} onDblClick=${(e) => e.stopPropagation()}
    onKeyDown=${(e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); }}
    onBlur=${() => editingSig.get() === editKey && finish(true)} />`;
}

export function Kbd({ keys }) {
  return html`<span class="kbd">${keys.map((k) => html`<kbd>${k}</kbd>`)}</span>`;
}

export const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const MOD = isMac ? '⌘' : 'Ctrl';

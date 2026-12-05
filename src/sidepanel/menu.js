// A small, keyboard-accessible context menu.
import { html, useEffect, useRef, useState } from '../vendor/preact-htm.js';
import { Icon } from './icons.js';

let setMenuState = () => {};

/** items: [{ label, icon?, onSelect, danger?, hint?, disabled? } | { separator: true } | { heading: 'Text' }] */
export function openMenu(event, items) {
  event.preventDefault();
  event.stopPropagation();
  let x = event.clientX;
  let y = event.clientY;
  if (!x && !y && event.currentTarget?.getBoundingClientRect) {
    const r = event.currentTarget.getBoundingClientRect();
    x = r.left + 12;
    y = r.bottom;
  }
  setMenuState({ x, y, items: items.filter(Boolean), returnFocus: document.activeElement });
}

export function closeMenu() {
  setMenuState(null);
}

export function MenuHost() {
  const [menu, setMenu] = useState(null);
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  setMenuState = setMenu;

  useEffect(() => {
    if (!menu || !ref.current) return;
    const el = ref.current;
    const { innerWidth: w, innerHeight: h } = window;
    const r = el.getBoundingClientRect();
    setPos({ left: Math.max(6, Math.min(menu.x, w - r.width - 6)), top: Math.max(6, Math.min(menu.y, h - r.height - 6)) });
    el.querySelector('[role="menuitem"]:not([disabled])')?.focus();
    const close = (e) => { if (!el.contains(e.target)) setMenu(null); };
    const onBlur = () => setMenu(null);
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onBlur);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onBlur);
    };
  }, [menu]);

  if (!menu) return null;
  const onKey = (e) => {
    const items = Array.from(ref.current.querySelectorAll('[role="menuitem"]:not([disabled])'));
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); setMenu(null); menu.returnFocus?.focus?.(); }
  };
  const select = (item) => {
    setMenu(null);
    menu.returnFocus?.focus?.();
    item.onSelect?.();
  };
  return html`<div class="menu" role="menu" ref=${ref} style=${`left:${pos.left}px;top:${pos.top}px`} onKeyDown=${onKey}>
    ${menu.items.map((item) =>
      item.separator ? html`<div class="menu-sep" role="separator"></div>`
      : item.heading ? html`<div class="menu-heading">${item.heading}</div>`
      : html`<button role="menuitem" class=${`menu-item ${item.danger ? 'danger' : ''}`} disabled=${item.disabled} onClick=${() => select(item)}>
          <span class="menu-icon">${item.emoji ? html`<span class="emoji">${item.emoji}</span>` : item.icon ? html`<${Icon} name=${item.icon} size=${15} />` : null}</span>
          <span class="menu-label">${item.label}</span>
          ${item.hint && html`<span class="menu-hint">${item.hint}</span>`}
        </button>`)}
  </div>`;
}

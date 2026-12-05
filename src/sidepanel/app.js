import { html, render, useEffect, useMemo, useRef, useState } from '../vendor/preact-htm.js';
import { startStore, useStore, send, onToast, undo, hidePanel, getToggleShortcut } from './store.js';
import { buildView } from '../lib/view.js';
import { SPACE_COLORS } from '../lib/state.js';
import { displayUrl } from '../lib/url.js';
import { Icon } from './icons.js';
import { Favicon, editingSig, isMac } from './ui.js';
import { Favorites, SpaceHeader, Pinned, Today } from './sections.js';
import { CommandBar } from './commandbar.js';
import { ArchivePage, SettingsPage, SpaceEditor } from './pages.js';
import { MenuHost, openMenu } from './menu.js';
import { LeftTip, ToggleTip, usePanelSide } from './lefttip.js';
import { dropTarget, useIndicator, indicatorClass } from './dnd.js';
import { attachSwipe, entranceFrom } from './swipe.js';

const SPACE_KEY = isMac ? 'Ctrl' : 'Alt';

function useTheme(setting) {
  const [dark, setDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const fn = () => setDark(mq.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, []);
  return setting === 'system' ? (dark ? 'dark' : 'light') : setting;
}

function spaceStyle(space) {
  const hue = SPACE_COLORS[space?.color] ?? 262;
  const sat = space?.color === 'graphite' ? '0%' : space?.color === 'slate' ? '18%' : '70%';
  return `--h:${hue};--sat:${sat}`;
}

function App() {
  const store = useStore();
  const [page, setPage] = useState('main');
  const [cmd, setCmd] = useState(null); // null | { initial }
  const [editingSpace, setEditingSpace] = useState(null);
  const side = usePanelSide();
  const [slide, setSlide] = useState('');
  const [enter, setEnter] = useState(null);
  const prevSpace = useRef(null);
  const mainRef = useRef(null);
  const swipeCarry = useRef(null);

  const view = useMemo(() => (store.ready ? buildView(store) : null), [store]);
  const theme = useTheme(store.local?.settings.theme || 'system');

  // Command bar requested by the global shortcut.
  useEffect(() => {
    if (!store.ready) return;
    const listener = (msg) => { if (msg?.type === 'focusSearch' && (msg.windowId === undefined || msg.windowId === store.windowId)) { setPage('main'); setCmd({ initial: '' }); } };
    chrome.runtime.onMessage.addListener(listener);
    chrome.storage.session.get('focusSearch').then(({ focusSearch }) => {
      if (focusSearch && focusSearch.windowId === store.windowId && Date.now() - focusSearch.at < 5000) {
        setCmd({ initial: '' });
        chrome.storage.session.remove('focusSearch');
      }
    });
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [store.ready]);

  // Slide direction when the Space changes.
  useEffect(() => {
    if (!view) return;
    const prev = prevSpace.current;
    if (prev && prev !== view.spaceId) {
      const a = view.spaces.findIndex((s) => s.id === prev);
      const b = view.spaces.findIndex((s) => s.id === view.spaceId);
      setSlide(b > a ? 'slide-from-right' : 'slide-from-left');
      // After a swipe, the new Space continues the motion instead of starting from rest.
      const from = entranceFrom(swipeCarry.current);
      setEnter(from === null ? null : Math.abs(from));
      swipeCarry.current = null;
    }
    prevSpace.current = view.spaceId;
  }, [view?.spaceId]);

  // Two-finger swipe over the Space content (re-attached as the content remounts per Space).
  const swipeCtx = useRef({});
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    return attachSwipe(el,
      () => {
        const v = swipeCtx.current.view;
        return { index: v.spaces.findIndex((s) => s.id === v.spaceId), count: v.spaces.length };
      },
      (delta, carry) => { swipeCarry.current = carry; swipeCtx.current.switchBy(delta); });
  }, [view?.spaceId, page]);

  // Keyboard handling lives on window so it works wherever focus is (including <body>).
  const keyCtx = useRef({});
  keyCtx.current = { view, setCmd, page, setPage, cmd, switchBy: (d) => switchByRef.current?.(d) };
  const switchByRef = useRef(null);
  useEffect(() => {
    const fn = (e) => keyCtx.current.view && onKeyDown(e, keyCtx.current);
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, []);

  if (!view) return html`<div class="app booting"></div>`;

  const switchBy = (delta) => {
    const i = view.spaces.findIndex((s) => s.id === view.spaceId);
    const next = view.spaces[i + delta];
    if (next) send({ type: 'switchSpace', spaceId: next.id });
  };
  switchByRef.current = switchBy;
  swipeCtx.current = { view, switchBy };

  const editSpace = (e, space = view.space) => {
    openMenu(e, [
      { label: 'Edit space…', icon: 'edit', onSelect: () => setEditingSpace(space.id) },
      { label: 'Rename', icon: 'edit', onSelect: () => editingSig.set(`space:${space.id}`) },
      { label: 'New folder', icon: 'folder', onSelect: () => newFolder() },
      { label: 'New space', icon: 'space', onSelect: () => newSpace() },
      { separator: true },
      view.spaces.length > 1 && { label: 'Delete space', icon: 'trash', danger: true, onSelect: () => send({ type: 'deleteSpace', spaceId: space.id }) },
    ]);
  };

  const newFolder = async () => {
    const r = await send({ type: 'createFolder', container: `space:${view.spaceId}`, index: 0 });
    if (r?.result) editingSig.set(`node:${r.result}`);
  };
  const newSpace = async () => {
    const r = await send({ type: 'createSpace', name: 'New space' });
    if (r?.result) setEditingSpace(r.result);
  };

  const editing = editingSpace && view.spaces.find((s) => s.id === editingSpace);

  return html`<div class=${`app theme-${theme}`} style=${spaceStyle(view.space)}>
    ${page === 'main' && html`<${LeftTip} side=${side} dismissed=${store.local.settings.sideHintDismissed} />`}
    ${page === 'main' && html`<${ToggleTip} show=${!store.local.settings.toggleHintDismissed && side !== 'loading'
      && (store.local.settings.sideHintDismissed || side === 'left')} />`}

    ${page === 'main' && html`
      <${TopBar} view=${view} onOpenCmd=${(initial) => setCmd({ initial })} />
      <main ref=${mainRef} class=${`scroll ${slide}`} key=${view.spaceId} style=${enter ? `--enter:${Math.round(enter)}px` : ''}
        onAnimationEnd=${(e) => { if (e.target === e.currentTarget) { setSlide(''); setEnter(null); } }}>
        <${Favorites} view=${view} />
        <${SpaceHeader} view=${view} onEditSpace=${editSpace} />
        <${Pinned} view=${view} />
        <${Today} view=${view} onNewTab=${() => setCmd({ initial: '' })} />
      </main>
      <${BottomBar} view=${view} onPage=${setPage} onNewFolder=${newFolder} onNewSpace=${newSpace}
        onEditSpace=${(e, s) => editSpace(e, s)} onNewTab=${() => setCmd({ initial: '' })} />
    `}
    ${page === 'archive' && html`<${ArchivePage} local=${store.local} onBack=${() => setPage('main')} />`}
    ${page === 'settings' && html`<${SettingsPage} local=${store.local} panelSide=${side === 'left' || side === 'right' ? side : null} onBack=${() => setPage('main')} />`}

    ${cmd && html`<${CommandBar} view=${view} initial=${cmd.initial} onClose=${() => setCmd(null)}
      onNavigate=${(p) => setPage(p)} onEditSpace=${() => setEditingSpace(view.spaceId)} />`}
    ${editing && html`<${SpaceEditor} space=${editing} canDelete=${view.spaces.length > 1} onClose=${() => setEditingSpace(null)} />`}
    <${MenuHost} />
    <${Toasts} />
  </div>`;
}

function onKeyDown(e, { view, setCmd, page, setPage, cmd, switchBy }) {
  if (e.defaultPrevented || document.querySelector('.menu, .sheet')) return;
  const target = e.target;
  const typing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable;
  const mod = isMac ? e.metaKey : e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); setCmd({ initial: '' }); return; }
  if (cmd) return;
  if (e.key === 'Escape' && page !== 'main') { e.preventDefault(); setPage('main'); return; }
  if (typing) return;
  if (e.key === '/') { e.preventDefault(); setCmd({ initial: '' }); return; }
  const spaceMod = isMac ? e.ctrlKey : e.altKey;
  if (spaceMod && /^[1-9]$/.test(e.key)) {
    const s = view.spaces[Number(e.key) - 1];
    if (s) { e.preventDefault(); send({ type: 'switchSpace', spaceId: s.id }); }
    return;
  }
  if (spaceMod && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); switchBy(e.key === 'ArrowRight' ? 1 : -1); return; }

  const rows = Array.from(document.querySelectorAll('[data-row]'));
  const current = target.closest?.('[data-row]');
  const i = rows.indexOf(current);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const next = rows[e.key === 'ArrowDown' ? Math.min(rows.length - 1, i + 1) : Math.max(0, i === -1 ? 0 : i - 1)];
    next?.focus();
    next?.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (!current) return;
  const key = current.dataset.row;
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); current.click(); return; }
  if (e.key === 'F2' && (key.startsWith('node:') || key.startsWith('group:'))) { e.preventDefault(); editingSig.set(key); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault();
    const [kind, id] = key.split(':');
    if (kind === 'tab') send({ type: 'closeTab', tabId: Number(id) });
    if (kind === 'node') send({ type: 'deleteNode', nodeId: id });
    rows[i + 1]?.focus();
  }
  if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
    e.preventDefault();
    const r = current.getBoundingClientRect();
    current.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: r.left + 24, clientY: r.bottom }));
  }
}

export function useToggleShortcut() {
  const [keys, setKeys] = useState('');
  useEffect(() => { getToggleShortcut().then(setKeys); }, []);
  return keys;
}

function TopBar({ view, onOpenCmd }) {
  const tab = view.activeTab;
  const toggleKeys = useToggleShortcut();
  const nav = (fn) => tab && fn(tab.id).catch(() => {});
  return html`<header class="topbar">
    <div class="nav-btns">
      <button class="icon-btn subtle hide-btn" title=${`Hide Bend${toggleKeys ? ` (${toggleKeys})` : ''}`} aria-label="Hide Bend" onClick=${hidePanel}><${Icon} name="panelLeft" size=${16} /></button>
      <span class="nav-spacer"></span>
      <button class="icon-btn subtle" title="Back" aria-label="Back" onClick=${() => nav((id) => chrome.tabs.goBack(id))}><${Icon} name="back" size=${16} /></button>
      <button class="icon-btn subtle" title="Forward" aria-label="Forward" onClick=${() => nav((id) => chrome.tabs.goForward(id))}><${Icon} name="forward" size=${16} /></button>
      <button class="icon-btn subtle" title="Reload" aria-label="Reload" onClick=${() => nav((id) => chrome.tabs.reload(id))}><${Icon} name="reload" size=${15} /></button>
    </div>
    <button class="address" onClick=${() => onOpenCmd(tab?.url || '')} title="Search or enter address">
      ${tab?.url ? html`<${Favicon} url=${tab.url} size=${14} />` : html`<${Icon} name="search" size=${14} />`}
      <span class="address-text">${tab?.url ? displayUrl(tab.url) : 'Search or enter address'}</span>
      <kbd>${isMac ? '⌘' : 'Ctrl'} K</kbd>
    </button>
  </header>`;
}

function BottomBar({ view, onPage, onNewFolder, onNewSpace, onEditSpace, onNewTab }) {
  const ind = useIndicator();
  return html`<footer class="bottombar">
    <button class="icon-btn subtle" title="Archive" aria-label="Archive" onClick=${() => onPage('archive')}><${Icon} name="archive" size=${17} /></button>
    <nav class="spaces" aria-label="Spaces">
      ${view.spaces.map((s, i) => {
        const key = `space-dot:${s.id}`;
        const active = s.id === view.spaceId;
        return html`<button key=${s.id} class=${`space-dot ${active ? 'active' : ''} ${indicatorClass(ind, key)}`} style=${spaceStyle(s)}
          title=${`${s.name}${s.todayCount ? ` · ${s.todayCount} tab${s.todayCount === 1 ? '' : 's'}` : ''}${i < 9 ? ` (${SPACE_KEY}+${i + 1})` : ''}`}
          aria-label=${s.name} aria-current=${active ? 'true' : undefined}
          onClick=${() => send({ type: 'switchSpace', spaceId: s.id })}
          onContextMenu=${(e) => onEditSpace(e, s)}
          ...${dropTarget(key, 'zone', (p) => {
            if (p.kind === 'node') send({ type: 'moveNodeToSpace', nodeId: p.id, spaceId: s.id });
            if (p.kind === 'tab') send({ type: 'moveTabToSpace', tabId: p.id, spaceId: s.id });
          }, (p) => p.kind !== 'url' && s.id !== view.spaceId)}>
          <span class="space-emoji">${s.icon}</span>
        </button>`;
      })}
    </nav>
    <button class="icon-btn subtle" title="New…" aria-label="New" onClick=${(e) => openMenu(e, [
      { label: 'New tab', icon: 'plus', onSelect: onNewTab },
      { label: 'New folder', icon: 'folder', onSelect: onNewFolder },
      { label: 'New space', icon: 'space', onSelect: onNewSpace },
    ])}><${Icon} name="plus" size=${18} /></button>
    <button class="icon-btn subtle" title="Settings" aria-label="Settings" onClick=${() => onPage('settings')}><${Icon} name="settings" size=${17} /></button>
  </footer>`;
}

function Toasts() {
  const [toasts, setToasts] = useState([]);
  useEffect(() => onToast((t) => {
    const id = Math.random();
    setToasts((list) => [...list.slice(-2), { ...t, id }]);
    setTimeout(() => setToasts((list) => list.filter((x) => x.id !== id)), t.undoId ? 8000 : 3500);
  }), []);
  useEffect(() => {
    const onKey = (e) => {
      const last = [...toasts].reverse().find((t) => t.undoId);
      if (last && (isMac ? e.metaKey : e.ctrlKey) && e.key.toLowerCase() === 'z' && !['INPUT', 'TEXTAREA'].includes(e.target.tagName)) {
        e.preventDefault();
        undo(last.undoId);
        setToasts((list) => list.filter((x) => x.id !== last.id));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toasts]);
  return html`<div class="toasts" role="status" aria-live="polite">
    ${toasts.map((t) => html`<div class="toast" key=${t.id}>
      <span>${t.text}</span>
      ${t.undoId && html`<button class="toast-undo" onClick=${() => { undo(t.undoId); setToasts((l) => l.filter((x) => x.id !== t.id)); }}>Undo</button>`}
    </div>`)}
  </div>`;
}

startStore().then(() => render(html`<${App} />`, document.getElementById('root')));


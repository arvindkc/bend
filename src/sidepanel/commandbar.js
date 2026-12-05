// The command bar: one box to find any tab, saved item, archived page or action, or go to a URL.
import { html, useEffect, useLayoutEffect, useMemo, useRef, useState } from '../vendor/preact-htm.js';
import { Icon } from './icons.js';
import { Favicon, MOD, editingSig } from './ui.js';
import { send, tidyToday, closeDuplicates, getSnapshot, SPLIT_SUPPORTED, splitWith, exitSplit } from './store.js';
import { rank, highlight } from '../lib/search.js';
import { toUrl, displayUrl, hostname } from '../lib/url.js';
import { shortAgo } from '../lib/time.js';

function Highlighted({ text, query }) {
  return highlight(query, text).map((r) => (r.match ? html`<mark>${r.text}</mark>` : r.text));
}

export function CommandBar({ view, initial = '', onClose, onNavigate, onEditSpace }) {
  const [query, setQuery] = useState(initial);
  // Split mode: "Split view with…" picks what to show beside the current tab.
  const [splitMode, setSplitMode] = useState(false);
  const [sel, setSel] = useState(0);
  const [history, setHistory] = useState([]);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const { local, session, tabs, windowId } = getSnapshot();

  useLayoutEffect(() => { inputRef.current?.focus(); inputRef.current?.select(); }, []);

  // History is opt-in (optional permission).
  useEffect(() => {
    if (!local.settings.searchHistory || !chrome.history || query.trim().length < 2) { setHistory([]); return; }
    let live = true;
    chrome.history.search({ text: query.trim(), maxResults: 20, startTime: 0 }).then((items) => live && setHistory(items)).catch(() => {});
    return () => { live = false; };
  }, [query]);

  const results = useMemo(() => {
    const q = query.trim();
    const items = [];
    const nodeOf = (tabId) => Object.keys(session.bindings).find((k) => session.bindings[k] === tabId);
    const active = view.activeTab;
    const activeNode = view.activeNodeId ? local.nodes[view.activeNodeId] : null;

    // Actions
    const act = (id, title, icon, run, keywords = '', hint = '') => items.push({ group: 'Actions', id: `act:${id}`, title, icon, run, hint, fields: [title, keywords], boost: q ? 6 : 0 });
    act('newtab', 'New tab', 'plus', () => send({ type: 'newTab' }), 'open blank');
    act('folder', 'New folder', 'folder', async () => { const r = await send({ type: 'createFolder', container: `space:${view.spaceId}`, index: 0 }); if (r?.result) editingSig.set(`node:${r.result}`); }, 'create add');
    act('space', 'New space', 'space', async () => { await send({ type: 'createSpace', name: 'New space' }); }, 'create add workspace');
    act('tidy', 'Tidy Today tabs', 'sparkle', () => tidyToday(view.spaceId), 'group organize clean sort', 'Alt+Shift+T');
    act('clear', 'Clear Today', 'sweep', () => send({ type: 'clearToday', spaceId: view.spaceId }), 'archive close all');
    act('dupes', 'Close duplicate tabs', 'copy', () => closeDuplicates(), 'dedupe duplicates');
    if (active && !activeNode) {
      act('pin', 'Pin current tab', 'pin', () => send({ type: 'pinTab', tabId: active.id, index: 0 }), 'save', 'Alt+Shift+D');
      act('fav', 'Add current tab to favorites', 'star', () => send({ type: 'pinTab', tabId: active.id, container: 'favorites' }), 'favorite');
    }
    if (activeNode) {
      act('reset', 'Back to saved page', 'reset', () => send({ type: 'resetNode', nodeId: activeNode.id }), 'reset pinned url');
      act('unpin', 'Unpin current tab', 'unpin', () => send({ type: 'unpinNode', nodeId: activeNode.id }), 'remove move today');
    }
    const activeSplit = typeof active?.splitViewId === 'number' && active.splitViewId !== -1;
    if (SPLIT_SUPPORTED && active) act('split', 'Split view with…', 'split', null, 'side by side two tabs pane', '⇧↵ on any result');
    if (SPLIT_SUPPORTED && activeSplit) act('unsplit', 'Exit split view', 'split', () => exitSplit(), 'unsplit close side by side');
    if (active?.url) act('copy', 'Copy current URL', 'link', () => navigator.clipboard.writeText(active.url), 'link address');
    act('archive', 'Open archive', 'archive', () => onNavigate('archive'), 'history closed restore');
    act('settings', 'Settings', 'settings', () => onNavigate('settings'), 'preferences options');
    act('editspace', 'Edit this space', 'edit', () => onEditSpace(), 'rename color icon');
    view.spaces.forEach((s, i) => {
      if (s.id !== view.spaceId) items.push({ group: 'Spaces', id: `space:${s.id}`, title: `Switch to ${s.name}`, emoji: s.icon, hint: i < 9 ? `${MOD}+${i + 1}` : '', fields: [s.name, 'switch space'], boost: q ? 8 : 0, run: () => send({ type: 'switchSpace', spaceId: s.id }) });
    });

    // Open tabs (all windows), saved items, archive.
    for (const t of tabs) {
      if (t.id === active?.id) continue;
      const nodeId = nodeOf(t.id);
      items.push({ group: 'Open tabs', id: `tab:${t.id}`, title: t.title || displayUrl(t.url), url: t.url, fields: [t.title || '', displayUrl(t.url)], boost: 20 + (t.windowId === windowId ? 4 : 0), hint: nodeId ? 'Pinned' : 'Switch', run: () => send({ type: 'activateTab', tabId: t.id }), splitTarget: t.windowId === windowId ? { tabId: t.id } : { url: t.url } });
    }
    for (const node of Object.values(local.nodes)) {
      if (node.kind !== 'link' || session.bindings[node.id] !== undefined) continue;
      items.push({ group: 'Pinned', id: `node:${node.id}`, title: node.title, url: node.url, fields: [node.title, displayUrl(node.url)], boost: 15, hint: 'Open', run: () => send({ type: 'openNode', nodeId: node.id }), splitTarget: { nodeId: node.id } });
    }
    if (q) {
      for (const e of local.archive.slice(0, 500)) {
        items.push({ group: 'Archive', id: `arc:${e.id}`, title: e.title, url: e.url, fields: [e.title, displayUrl(e.url)], boost: 0, hint: shortAgo(e.archivedAt), run: () => send({ type: 'restoreArchived', id: e.id }), splitTarget: { url: e.url } });
      }
      for (const h of history) {
        items.push({ group: 'History', id: `hist:${h.id}`, title: h.title || displayUrl(h.url), url: h.url, fields: [h.title || '', displayUrl(h.url)], boost: -5, hint: h.lastVisitTime ? shortAgo(h.lastVisitTime) : '', run: () => send({ type: 'newTab', url: h.url }), splitTarget: { url: h.url } });
      }
    }

    let ranked;
    if (splitMode) {
      // Only things that can go beside the current tab; with no query, this window's tabs first.
      const paired = activeSplit ? new Set(tabs.filter((t) => t.splitViewId === active.splitViewId).map((t) => t.id)) : new Set();
      const pool = items.filter((i) => i.splitTarget && !paired.has(i.splitTarget.tabId)).map((i) => ({ ...i, hint: 'Split' }));
      ranked = q ? rank(q, pool, 40) : pool.filter((i) => i.group === 'Open tabs' && i.splitTarget.tabId !== undefined).concat(pool.filter((i) => i.group === 'Pinned')).slice(0, 30);
    } else {
      ranked = q ? rank(q, items, 40) : items.filter((i) => i.group === 'Actions' || i.group === 'Spaces').slice(0, 12);
    }
    // De-duplicate by URL (keep the best-ranked, i.e. open tab beats archive).
    const seen = new Set();
    ranked = ranked.filter((r) => { if (!r.url) return true; const k = r.url; if (seen.has(k)) return false; seen.add(k); return true; });

    if (q) {
      const url = toUrl(q);
      const go = url
        ? { group: 'Go', id: 'go:url', title: `Open ${displayUrl(url)}`, url, icon: 'globe', hint: 'Enter', run: () => send({ type: 'newTab', url }), splitTarget: { url } }
        : { group: 'Go', id: 'go:search', title: `Search for “${q}”`, icon: 'search', hint: 'Enter', run: () => chrome.search.query({ text: q, disposition: 'NEW_TAB' }) };
      // A URL wins outright; a search goes first only if nothing matches well.
      if (splitMode && !go.splitTarget) { /* searches can't open in a split */ }
      else if (url || !ranked.length) ranked.unshift(go);
      else { go.hint = ''; ranked.splice(Math.min(ranked.length, 3), 0, go); }
    }
    return ranked;
  }, [query, history, view, local, session, tabs, splitMode]);

  useEffect(() => setSel(0), [query, splitMode]);
  useEffect(() => {
    listRef.current?.querySelector('.cmd-item.selected')?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  const run = (item, split = false) => {
    if (!item) return;
    if (item.id === 'act:split') { setSplitMode(true); setQuery(''); inputRef.current?.focus(); return; }
    if ((split || splitMode) && SPLIT_SUPPORTED && item.splitTarget) { onClose(); splitWith(item.splitTarget); return; }
    if (splitMode) return;
    onClose();
    item.run();
  };

  const onKey = (e) => {
    if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) { e.preventDefault(); setSel((s) => Math.min(results.length - 1, s + 1)); }
    else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); run(results[sel], e.shiftKey); }
    else if (e.key === 'Backspace' && splitMode && !query) { e.preventDefault(); setSplitMode(false); }
    else if (e.key === 'Escape') { e.preventDefault(); if (splitMode) setSplitMode(false); else onClose(); }
  };

  let lastGroup = null;
  return html`<div class="cmd-backdrop" onMouseDown=${(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div class="cmd" role="dialog" aria-label="Command bar">
      <div class="cmd-input">
        ${splitMode ? html`<span class="cmd-mode"><${Icon} name="split" size=${13} /> Split with</span>` : html`<${Icon} name="search" size=${16} />`}
        <input ref=${inputRef} value=${query} placeholder=${splitMode ? 'Show beside this tab…' : 'Search tabs or enter a URL'}
          role="combobox" aria-expanded="true" aria-controls="cmd-list" aria-activedescendant=${results[sel] ? `cmd-${sel}` : undefined}
          onInput=${(e) => setQuery(e.currentTarget.value)} onKeyDown=${onKey} spellcheck="false" autocomplete="off" />
        <kbd class="esc">esc</kbd>
      </div>
      <ul class="cmd-list" id="cmd-list" role="listbox" ref=${listRef}>
        ${results.map((r, i) => {
          const header = r.group !== lastGroup ? html`<li class="cmd-group" role="presentation">${r.group}</li>` : null;
          lastGroup = r.group;
          return html`${header}<li id=${`cmd-${i}`} role="option" aria-selected=${i === sel}
            class=${`cmd-item ${i === sel ? 'selected' : ''}`} onMouseMove=${() => sel !== i && setSel(i)} onClick=${() => run(r)}>
            <span class="cmd-icon">${r.emoji ? html`<span class="emoji">${r.emoji}</span>` : r.icon ? html`<${Icon} name=${r.icon} size=${15} />` : html`<${Favicon} url=${r.url} size=${16} />`}</span>
            <span class="cmd-text">
              <span class="cmd-title"><${Highlighted} text=${r.title} query=${query} /></span>
              ${r.url && r.group !== 'Go' && html`<span class="cmd-sub">${hostname(r.url) || r.url}</span>`}
            </span>
            ${r.hint && html`<span class="cmd-hint">${r.hint}</span>`}
          </li>`;
        })}
        ${!results.length && html`<li class="cmd-empty">No matches</li>`}
      </ul>
      ${SPLIT_SUPPORTED && html`<div class="cmd-footer"><span><kbd>↵</kbd> ${splitMode ? 'split view' : 'open'}</span>${!splitMode && html`<span><kbd>⇧↵</kbd> split view</span>`}<span><kbd>esc</kbd> ${splitMode ? 'back' : 'close'}</span></div>`}
    </div>
  </div>`;
}

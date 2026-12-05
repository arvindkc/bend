// Favorites, Space header, pinned tree and Today: the heart of the sidebar.
import { html, useEffect, useState } from '../vendor/preact-htm.js';
import { Icon } from './icons.js';
import { Favicon, EditableText, editingSig, MOD } from './ui.js';
import { send, tidyToday, closeDuplicates, getSnapshot, SPLIT_SUPPORTED, splitWith, exitSplit } from './store.js';
import { draggable, dropTarget, useIndicator, indicatorClass } from './dnd.js';
import { openMenu } from './menu.js';
import { msUntilArchive } from '../lib/archive.js';
import { timeLeft } from '../lib/time.js';
import { displayUrl, hostname } from '../lib/url.js';

// ---------------------------------------------------------------------------------------------
// Drop logic shared by every target.

/** Handle a drop into a saved-items container (favorites / space / folder). */
function dropIntoContainer(payload, container, index) {
  if (payload.kind === 'node') return send({ type: 'moveNode', nodeId: payload.id, container, index });
  if (payload.kind === 'tab') return send({ type: 'pinTab', tabId: payload.id, container, index });
  if (payload.kind === 'url') return send({ type: 'saveUrl', url: payload.url, title: payload.title, container, index });
}

/** Handle a drop into Today, relative to a tab or into a group. */
function dropIntoToday(payload, spaceId, where) {
  if (payload.kind === 'tab') return send({ type: 'moveTodayTab', tabId: payload.id, spaceId, ...where });
  if (payload.kind === 'node') return send({ type: 'unpinNode', nodeId: payload.id, spaceId, ...where });
  if (payload.kind === 'url') return send({ type: 'newTab', url: payload.url });
}

const notFolderIntoFavorites = (payload) => !(payload.kind === 'node' && getSnapshot().local?.nodes[payload.id]?.kind === 'folder');

// ---------------------------------------------------------------------------------------------
// Menus

const inSplit = (t) => typeof t?.splitViewId === 'number' && t.splitViewId !== -1;

/** "Split view with current tab" / "Exit split view" for a row, when Chrome supports it. */
function splitItem(view, { tab, nodeId }) {
  if (!SPLIT_SUPPORTED) return null;
  const active = view.activeTab;
  if (tab && inSplit(tab) && (tab.id === active?.id || tab.splitViewId === active?.splitViewId)) {
    return { label: 'Exit split view', icon: 'split', onSelect: () => exitSplit() };
  }
  if (!active || tab?.id === active.id) return null;
  return { label: 'Open in split view', icon: 'split', hint: 'Beside current tab', onSelect: () => splitWith(tab ? { tabId: tab.id } : { nodeId }) };
}

function spaceMoveItems(view, onPick, excludeId) {
  const others = view.spaces.filter((s) => s.id !== excludeId);
  if (!others.length) return [];
  return [{ separator: true }, { heading: 'Move to space' }, ...others.map((s) => ({ label: s.name, emoji: s.icon, onSelect: () => onPick(s.id) }))];
}

function nodeMenu(e, it, view, { inFavorites }) {
  const { node, tab } = it;
  const copy = (text) => navigator.clipboard.writeText(text).catch(() => {});
  if (node.kind === 'folder') {
    return openMenu(e, [
      { label: 'Rename', icon: 'edit', hint: 'F2', onSelect: () => editingSig.set(`node:${node.id}`) },
      { label: 'New folder inside', icon: 'folder', onSelect: async () => { const r = await send({ type: 'createFolder', container: `folder:${node.id}`, index: 0 }); if (r?.result) editingSig.set(`node:${r.result}`); } },
      { label: node.collapsed ? 'Expand' : 'Collapse', icon: 'chevron', onSelect: () => send({ type: 'toggleFolder', nodeId: node.id }) },
      ...(it.openCount ? [{ label: `Close ${it.openCount} open tab${it.openCount === 1 ? '' : 's'}`, icon: 'close', onSelect: () => closeFolderTabs(it) }] : []),
      ...spaceMoveItems(view, (spaceId) => send({ type: 'moveNodeToSpace', nodeId: node.id, spaceId }), view.spaceId),
      { separator: true },
      { label: 'Delete folder', icon: 'trash', danger: true, onSelect: () => send({ type: 'deleteNode', nodeId: node.id }) },
    ]);
  }
  openMenu(e, [
    { label: tab ? 'Go to tab' : 'Open', icon: 'arrowRight', onSelect: () => send({ type: 'openNode', nodeId: node.id }) },
    splitItem(view, { tab, nodeId: node.id }),
    { label: 'Rename', icon: 'edit', hint: 'F2', onSelect: () => editingSig.set(`node:${node.id}`) },
    it.navigatedAway && { label: 'Back to saved page', icon: 'reset', onSelect: () => send({ type: 'resetNode', nodeId: node.id }) },
    it.navigatedAway && { label: 'Set to current page', icon: 'pin', onSelect: () => send({ type: 'updateNodeUrl', nodeId: node.id }) },
    { label: 'Copy link', icon: 'link', onSelect: () => copy(node.url) },
    it.navigatedAway && { label: 'Copy current page link', icon: 'link', onSelect: () => copy(tab.url) },
    { separator: true },
    inFavorites
      ? { label: 'Move to pinned', icon: 'pin', onSelect: () => send({ type: 'moveNode', nodeId: node.id, container: `space:${view.spaceId}`, index: 0 }) }
      : { label: 'Add to favorites', icon: 'star', onSelect: () => send({ type: 'moveNode', nodeId: node.id, container: 'favorites' }) },
    { label: 'Move to Today', icon: 'unpin', onSelect: () => send({ type: 'unpinNode', nodeId: node.id, spaceId: view.spaceId }) },
    !inFavorites && { label: 'Duplicate', icon: 'copy', onSelect: () => send({ type: 'duplicateNode', nodeId: node.id }) },
    ...(!inFavorites ? spaceMoveItems(view, (spaceId) => send({ type: 'moveNodeToSpace', nodeId: node.id, spaceId }), view.spaceId) : []),
    { separator: true },
    tab && { label: 'Close tab', icon: 'close', hint: 'Keeps it saved', onSelect: () => send({ type: 'closeNodeTab', nodeId: node.id }) },
    { label: inFavorites ? 'Remove favorite' : 'Delete', icon: 'trash', danger: true, onSelect: () => send({ type: 'deleteNode', nodeId: node.id }) },
  ]);
}

function closeFolderTabs(it) {
  const walk = (items) => items.forEach((c) => { if (c.tab) send({ type: 'closeNodeTab', nodeId: c.node.id }); if (c.children) walk(c.children); });
  walk(it.children);
}

function tabMenu(e, tab, view) {
  openMenu(e, [
    splitItem(view, { tab }),
    { label: 'Pin', icon: 'pin', hint: 'Alt+Shift+D', onSelect: () => send({ type: 'pinTab', tabId: tab.id, index: 0 }) },
    { label: 'Add to favorites', icon: 'star', onSelect: () => send({ type: 'pinTab', tabId: tab.id, container: 'favorites' }) },
    { label: 'Copy link', icon: 'link', onSelect: () => navigator.clipboard.writeText(tab.url || '').catch(() => {}) },
    { label: 'Duplicate', icon: 'copy', onSelect: () => send({ type: 'newTab', url: tab.url }) },
    tab.audible || tab.mutedInfo?.muted ? { label: tab.mutedInfo?.muted ? 'Unmute' : 'Mute', icon: tab.mutedInfo?.muted ? 'sound' : 'muted', onSelect: () => chrome.tabs.update(tab.id, { muted: !tab.mutedInfo?.muted }) } : null,
    ...spaceMoveItems(view, (spaceId) => send({ type: 'moveTabToSpace', tabId: tab.id, spaceId }), view.spaceId),
    { separator: true },
    { label: 'Archive', icon: 'archive', onSelect: () => send({ type: 'archiveTab', tabId: tab.id }) },
    { label: 'Close', icon: 'close', danger: true, onSelect: () => send({ type: 'closeTab', tabId: tab.id }) },
  ]);
}

// ---------------------------------------------------------------------------------------------
// Favorites

export function Favorites({ view }) {
  const ind = useIndicator();
  const items = view.favorites;
  const zone = dropTarget('fav-zone', 'zone', (p) => dropIntoContainer(p, 'favorites'), notFolderIntoFavorites);
  if (!items.length) {
    return html`<section class=${`favorites empty ${indicatorClass(ind, 'fav-zone')}`} aria-label="Favorites" ...${zone}>
      <${Icon} name="star" size=${14} /> <span>Drag a tab here to make it a favorite</span>
    </section>`;
  }
  const cols = items.length <= 4 ? items.length : items.length <= 8 ? Math.ceil(items.length / 2) : 4;
  return html`<section class=${`favorites ${indicatorClass(ind, 'fav-zone')}`} aria-label="Favorites" style=${`--cols:${Math.max(cols, 1)}`} ...${zone}>
    ${items.map((it, i) => {
      const key = `fav:${it.node.id}`;
      return html`<button key=${it.node.id} data-row=${`node:${it.node.id}`}
        class=${`fav ${it.isActive ? 'active' : ''} ${it.tab ? 'open' : ''} ${it.navigatedAway ? 'away' : ''} ${indicatorClass(ind, key)}`}
        title=${it.navigatedAway ? `${it.title}\nNow on: ${it.currentTitle}\nClick again to go back to the saved page` : it.title}
        aria-label=${it.navigatedAway ? `${it.title}, away from saved page` : it.title} aria-current=${it.isActive ? 'page' : undefined}
        onClick=${() => send({ type: it.isActive && it.navigatedAway ? 'resetNode' : 'openNode', nodeId: it.node.id })}
        onAuxClick=${(e) => { if (e.button === 1 && it.tab) send({ type: 'closeNodeTab', nodeId: it.node.id }); }}
        onContextMenu=${(e) => nodeMenu(e, it, view, { inFavorites: true })}
        ...${draggable({ kind: 'node', id: it.node.id, url: it.node.url })}
        ...${dropTarget(key, 'grid', (p, pos) => dropIntoContainer(p, 'favorites', i + (pos === 'after' ? 1 : 0)), notFolderIntoFavorites)}>
        <${Favicon} url=${it.node.url} size=${20} loading=${it.tab?.status === 'loading' && !it.tab?.favIconUrl} />
        ${it.tab?.audible && html`<span class="fav-sound"><${Icon} name="sound" size=${10} /></span>`}
        ${it.navigatedAway && html`<span class="fav-away" aria-hidden="true"><${Icon} name="reset" size=${9} /></span>`}
      </button>`;
    })}
  </section>`;
}

// ---------------------------------------------------------------------------------------------
// Space header + pinned tree

export function SpaceHeader({ view, onEditSpace }) {
  const { space } = view;
  return html`<div class="space-header" onDblClick=${() => editingSig.set(`space:${space.id}`)}
      onContextMenu=${(e) => onEditSpace(e, space)}>
    <span class="space-icon">${space.icon}</span>
    <${EditableText} editKey=${`space:${space.id}`} value=${space.name} placeholder="Space name" class="space-name"
      onSave=${(name) => send({ type: 'updateSpace', spaceId: space.id, name })} />
    <button class="icon-btn subtle" title="Space options" aria-label="Space options" onClick=${(e) => onEditSpace(e, space)}>
      <${Icon} name="more" size=${14} />
    </button>
  </div>`;
}

export function Pinned({ view }) {
  const ind = useIndicator();
  const container = `space:${view.spaceId}`;
  const zone = dropTarget('pinned-end', 'zone', (p) => dropIntoContainer(p, container));
  return html`<section class="pinned" aria-label="Pinned">
    <ul class="tree" role="tree">
      ${view.tree.map((it, i) => html`<${TreeItem} key=${it.node.id} it=${it} view=${view} container=${container} index=${i} ind=${ind} />`)}
    </ul>
    <div class=${`pinned-drop ${view.tree.length ? '' : 'empty'} ${indicatorClass(ind, 'pinned-end')}`} ...${zone}>
      ${!view.tree.length && html`<${Icon} name="pin" size=${14} /><span>Drag tabs here to pin them</span>`}
    </div>
  </section>`;
}

function TreeItem({ it, view, container, index, ind }) {
  const { node } = it;
  const key = `node:${node.id}`;
  const pad = `--depth:${it.depth}`;
  if (node.kind === 'folder') {
    const open = !node.collapsed;
    const inner = `folder:${node.id}`;
    return html`<li role="treeitem" aria-expanded=${open} class="tree-li">
      <div data-row=${key} tabindex="-1" style=${pad}
        class=${`row folder ${it.containsActive && !open ? 'has-active' : ''} ${indicatorClass(ind, key)}`}
        onClick=${() => send({ type: 'toggleFolder', nodeId: node.id })}
        onDblClick=${(e) => { e.preventDefault(); editingSig.set(key); }}
        onContextMenu=${(e) => nodeMenu(e, it, view, {})}
        ...${draggable({ kind: 'node', id: node.id })}
        ...${dropTarget(key, 'folder', (p, pos) => (pos === 'inside' ? dropIntoContainer(p, inner, 0) : dropIntoContainer(p, container, index + (pos === 'after' ? 1 : 0))))}>
        <span class="row-icon"><${Icon} name=${open ? 'folderOpen' : 'folder'} size=${16} /></span>
        <${EditableText} editKey=${key} value=${node.title} placeholder="Folder name" onSave=${(title) => send({ type: 'renameNode', nodeId: node.id, title })} />
        ${!open && it.children.length > 0 && html`<span class="count">${it.children.length}</span>`}
      </div>
      ${open && html`<ul role="group" class="tree-children" style=${pad}>
        ${it.children.map((c, i) => html`<${TreeItem} key=${c.node.id} it=${c} view=${view} container=${inner} index=${i} ind=${ind} />`)}
        ${!it.children.length && html`<li class="folder-empty" style=${`--depth:${it.depth + 1}`}
          ...${dropTarget(`${key}:empty`, 'zone', (p) => dropIntoContainer(p, inner, 0))}>Empty folder</li>`}
      </ul>`}
    </li>`;
  }
  return html`<li role="treeitem" class="tree-li">
    <${LinkRow} it=${it} view=${view} rowKey=${key} style=${pad} ind=${ind}
      drop=${dropTarget(key, 'list', (p, pos) => dropIntoContainer(p, container, index + (pos === 'after' ? 1 : 0)))} />
  </li>`;
}

function LinkRow({ it, view, rowKey, style, drop, ind }) {
  const { node, tab } = it;
  const loading = tab?.status === 'loading';
  return html`<div data-row=${rowKey} tabindex="-1" style=${style}
      class=${`row link ${it.isActive ? 'active' : ''} ${!it.isActive && inSplit(tab) && tab.splitViewId === view.activeTab?.splitViewId ? 'split-partner' : ''} ${tab ? 'open' : 'unloaded'} ${indicatorClass(ind, rowKey)}`}
      title=${`${it.title}\n${displayUrl(node.url)}`} aria-current=${it.isActive ? 'page' : undefined}
      onClick=${(e) => { if (!e.defaultPrevented) send({ type: 'openNode', nodeId: node.id }); }}
      onAuxClick=${(e) => { if (e.button === 1) send({ type: 'closeNodeTab', nodeId: node.id }); }}
      onDblClick=${(e) => { e.preventDefault(); editingSig.set(rowKey); }}
      onContextMenu=${(e) => nodeMenu(e, it, view, {})}
      ...${draggable({ kind: 'node', id: node.id, url: tab?.url || node.url })}
      ...${drop}>
    <span class="row-icon">
      ${it.navigatedAway
        ? html`<button class="favicon-btn" title="Back to saved page" aria-label="Back to saved page"
            onClick=${(e) => { e.preventDefault(); e.stopPropagation(); send({ type: 'resetNode', nodeId: node.id }); }}>
            <${Favicon} url=${node.url} size=${16} /><span class="reset-badge"><${Icon} name="reset" size=${9} /></span></button>`
        : html`<${Favicon} url=${tab?.url || node.url} size=${16} loading=${loading && !tab?.favIconUrl} />`}
    </span>
    <${EditableText} editKey=${rowKey} value=${it.title} placeholder=${node.title} onSave=${(title) => send({ type: 'renameNode', nodeId: node.id, title })} />
    ${it.navigatedAway && html`<span class="sub away" title=${tab.url}>/ ${it.currentTitle || hostname(tab.url)}</span>`}
    ${inSplit(tab) && html`<span class="split-badge" title="In split view"><${Icon} name="split" size=${12} /></span>`}
    ${tab?.audible && html`<${MuteButton} tab=${tab} />`}
    ${tab && html`<button class="row-action" title="Close tab (stays pinned)" aria-label="Close tab"
      onClick=${(e) => { e.preventDefault(); e.stopPropagation(); send({ type: 'closeNodeTab', nodeId: node.id }); }}>
      <${Icon} name="close" size=${13} /></button>`}
  </div>`;
}

function MuteButton({ tab }) {
  const muted = tab.mutedInfo?.muted;
  return html`<button class="row-action sound visible" title=${muted ? 'Unmute' : 'Mute'} aria-label=${muted ? 'Unmute' : 'Mute'}
    onClick=${(e) => { e.preventDefault(); e.stopPropagation(); chrome.tabs.update(tab.id, { muted: !muted }); }}>
    <${Icon} name=${muted ? 'muted' : 'sound'} size=${13} /></button>`;
}

// ---------------------------------------------------------------------------------------------
// Today

export function Today({ view, onNewTab }) {
  const ind = useIndicator();
  const { today, spaceId } = view;
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, []);
  const { local, session } = getSnapshot();
  const count = today.all.length;
  const divider = dropTarget('today-top', 'zone', (p) => dropIntoToday(p, spaceId, { index: 0 }));
  return html`<section class="today" aria-label="Today">
    <div class=${`divider ${indicatorClass(ind, 'today-top')}`} ...${divider}>
      <span class="divider-line"></span>
      <span class="divider-label">Today</span>
      ${count > 1 && html`<button class="pill-btn" title="Group Today tabs (Alt+Shift+T)" onClick=${() => tidyToday(spaceId)}
        onContextMenu=${(e) => openMenu(e, [{ label: 'Tidy into groups', icon: 'sparkle', onSelect: () => tidyToday(spaceId) }, { label: 'Close duplicates', icon: 'copy', onSelect: () => closeDuplicates() }])}>
        <${Icon} name="sparkle" size=${13} /> Tidy</button>`}
      ${count > 0 && html`<button class="pill-btn" title="Archive every Today tab in this space" onClick=${() => send({ type: 'clearToday', spaceId })}>
        <${Icon} name="sweep" size=${13} /> Clear</button>`}
      <span class="divider-line"></span>
    </div>
    <button class="row new-tab" data-row="new-tab" onClick=${onNewTab} title=${`New tab (${MOD}+K for the command bar)`}>
      <span class="row-icon"><${Icon} name="plus" size=${16} /></span><span class="label">New Tab</span>
    </button>
    <ul class="today-list">
      ${today.loose.map((t) => html`<${TabRow} key=${t.id} tab=${t} view=${view} ind=${ind} local=${local} session=${session} />`)}
      ${today.groups.map(({ group, tabs }) => html`<${Group} key=${group.id} group=${group} tabs=${tabs} view=${view} ind=${ind} local=${local} session=${session} />`)}
    </ul>
    ${count === 0 && html`<div class="today-empty"><span class="calm">All clear.</span> New tabs land here and archive themselves${local.settings.archiveAfterMinutes ? '' : ' (auto-archive is off)'}.</div>`}
    <div class="today-drop" ...${dropTarget('today-end', 'zone', (p) => dropIntoToday(p, spaceId, { index: 9999 }))}></div>
  </section>`;
}

function Group({ group, tabs, view, ind, local, session }) {
  const key = `group:${group.id}`;
  const { spaceId } = view;
  const act = (type, extra = {}) => send({ type, spaceId, groupId: group.id, ...extra });
  return html`<li class="group">
    <div data-row=${key} tabindex="-1" class=${`row group-header ${indicatorClass(ind, key)}`}
      onClick=${() => act('toggleGroup')} onDblClick=${(e) => { e.preventDefault(); editingSig.set(key); }}
      onContextMenu=${(e) => openMenu(e, [
        { label: 'Rename', icon: 'edit', onSelect: () => editingSig.set(key) },
        { label: 'Save as pinned folder', icon: 'folder', onSelect: () => act('groupToFolder') },
        { label: 'Ungroup', icon: 'ungroup', onSelect: () => act('ungroup') },
        { separator: true },
        { label: `Close ${tabs.length} tab${tabs.length === 1 ? '' : 's'}`, icon: 'close', danger: true, onSelect: () => act('closeGroup') },
      ])}
      ...${dropTarget(key, 'zone', (p) => dropIntoToday(p, spaceId, { groupId: group.id }), (p) => p.kind !== 'url')}>
      <span class=${`chev ${group.collapsed ? '' : 'open'}`}><${Icon} name="chevron" size=${12} /></span>
      <${EditableText} editKey=${key} value=${group.name} placeholder="Group name" onSave=${(name) => act('renameGroup', { name })} />
      <span class="count">${tabs.length}</span>
      <button class="row-action" title="Save as pinned folder" aria-label="Save as pinned folder" onClick=${(e) => { e.stopPropagation(); act('groupToFolder'); }}><${Icon} name="folder" size=${13} /></button>
      <button class="row-action" title="Ungroup" aria-label="Ungroup" onClick=${(e) => { e.stopPropagation(); act('ungroup'); }}><${Icon} name="ungroup" size=${13} /></button>
      <button class="row-action" title="Close all" aria-label="Close all tabs in group" onClick=${(e) => { e.stopPropagation(); act('closeGroup'); }}><${Icon} name="close" size=${13} /></button>
    </div>
    ${!group.collapsed && html`<ul class="group-tabs">
      ${tabs.map((t) => html`<${TabRow} key=${t.id} tab=${t} view=${view} ind=${ind} local=${local} session=${session} nested />`)}
    </ul>`}
  </li>`;
}

function TabRow({ tab, view, ind, local, session, nested }) {
  const key = `tab:${tab.id}`;
  const active = tab.id === view.activeTab?.id;
  const splitPartner = !active && inSplit(tab) && tab.splitViewId === view.activeTab?.splitViewId;
  const left = local.settings.showArchiveCountdown ? msUntilArchive(tab, session, local.settings, Date.now()) : null;
  const title = tab.title || displayUrl(tab.url) || 'New Tab';
  return html`<li>
    <div data-row=${key} tabindex="-1" style=${nested ? '--depth:1' : ''}
      class=${`row tab ${active ? 'active' : ''} ${splitPartner ? 'split-partner' : ''} ${tab.discarded ? 'discarded' : ''} ${indicatorClass(ind, key)}`}
      title=${`${title}\n${displayUrl(tab.url)}`} aria-current=${active ? 'page' : undefined}
      onClick=${() => send({ type: 'activateTab', tabId: tab.id })}
      onAuxClick=${(e) => { if (e.button === 1) send({ type: 'closeTab', tabId: tab.id }); }}
      onContextMenu=${(e) => tabMenu(e, tab, view)}
      ...${draggable({ kind: 'tab', id: tab.id, url: tab.url })}
      ...${dropTarget(key, 'list', (p, pos) => dropIntoToday(p, view.spaceId, { targetTabId: tab.id, after: pos === 'after' }), (p) => p.kind !== 'url')}>
      <span class="row-icon"><${Favicon} url=${tab.url} size=${16} loading=${tab.status === 'loading' && !tab.favIconUrl} /></span>
      <span class="label">${title}</span>
      ${inSplit(tab) && html`<span class="split-badge" title="In split view"><${Icon} name="split" size=${12} /></span>`}
      ${left !== null && !active && !splitPartner && !tab.audible && html`<span class="countdown">${timeLeft(left)}</span>`}
      ${(tab.audible || tab.mutedInfo?.muted) && html`<${MuteButton} tab=${tab} />`}
      <button class="row-action" title="Close tab" aria-label="Close tab"
        onClick=${(e) => { e.stopPropagation(); send({ type: 'closeTab', tabId: tab.id }); }}>
        <${Icon} name="close" size=${13} /></button>
    </div>
  </li>`;
}

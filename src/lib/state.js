// Bend's data model and every mutation of it.
//
// There are two pieces of state:
//   local   - chrome.storage.local: spaces, favorites, pinned items/folders, archive, settings.
//             Survives restarts and is what export/import covers.
//   session - chrome.storage.session: how saved items map onto live tab ids, which Space each
//             Today tab belongs to, Today ordering and Tidy groups. Tab ids change on restart,
//             so this is rebuilt each browser session.
//
// `apply()` is a pure function: (local, session, action, ctx) -> new state + effects. The service
// worker executes the effects (open/close/activate tabs). That keeps every rule testable in Node.

import { isBlankUrl, sameDestination } from './url.js';
import { DAY } from './time.js';

export const SCHEMA = 1;
export const MAX_ARCHIVE = 2000;

export const SPACE_COLORS = {
  violet: 262, blue: 218, sky: 199, teal: 172, green: 145, lime: 95,
  amber: 42, orange: 24, rose: 350, pink: 322, slate: 220, graphite: 0,
};

export const SPACE_ICONS = ['✦', '🏠', '💼', '🧪', '📚', '🎨', '🎧', '✈️', '🌱', '⚡', '🧭', '🛠️', '🎮', '💡', '🗂️', '❤️'];

export function uid() {
  const rand = globalThis.crypto?.getRandomValues
    ? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(36).padStart(2, '0')).join('')
    : Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  return rand.slice(0, 12);
}

export function defaultSettings() {
  return {
    archiveAfterMinutes: 24 * 60,
    archiveRetentionDays: 30,
    newTabsOnTop: true,
    theme: 'system',
    tidyMirrorTabGroups: false,
    tidyUseOnDeviceAI: false,
    searchHistory: false,
    showArchiveCountdown: true,
    sideHintDismissed: false,
    toggleHintDismissed: false,
    onboarded: false,
  };
}

export function createSpace({ name = 'Space', icon = '✦', color = 'violet' } = {}) {
  return { id: uid(), name, icon, color, children: [] };
}

export function createInitialState() {
  const space = createSpace({ name: 'Personal', icon: '✦', color: 'violet' });
  return {
    schema: SCHEMA,
    settings: defaultSettings(),
    spaces: [space],
    favorites: [],
    nodes: {},
    archive: [],
    lastSpaceId: space.id,
  };
}

export function createInitialSession() {
  return {
    bindings: {}, // nodeId -> tabId
    tabSpace: {}, // tabId -> spaceId
    todayOrder: {}, // spaceId -> [tabId]  (newest first by default)
    groups: {}, // spaceId -> [{ id, name, key, collapsed, custom, tabIds }]
    windowSpace: {}, // windowId -> spaceId
    lastActive: {}, // tabId -> timestamp, fallback when tab.lastAccessed is unavailable
  };
}

/** Bring stored data up to date and repair anything inconsistent. Never throws. */
export function normalizeLocal(raw) {
  const base = createInitialState();
  if (!raw || typeof raw !== 'object') return base;
  const local = {
    schema: SCHEMA,
    settings: { ...defaultSettings(), ...(raw.settings || {}) },
    spaces: Array.isArray(raw.spaces) && raw.spaces.length ? raw.spaces : base.spaces,
    favorites: Array.isArray(raw.favorites) ? raw.favorites : [],
    nodes: raw.nodes && typeof raw.nodes === 'object' ? raw.nodes : {},
    archive: Array.isArray(raw.archive) ? raw.archive : [],
    lastSpaceId: raw.lastSpaceId,
  };
  for (const s of local.spaces) {
    s.id ||= uid();
    s.name ||= 'Space';
    s.icon ||= '✦';
    s.color = SPACE_COLORS[s.color] !== undefined ? s.color : 'violet';
    s.children = Array.isArray(s.children) ? s.children : [];
  }
  // Drop dangling references and guarantee every node lives in exactly one container.
  const seen = new Set();
  const clean = (list) => list.filter((id) => {
    const node = local.nodes[id];
    if (!node || seen.has(id)) return false;
    seen.add(id);
    if (node.kind === 'folder') node.children = clean(Array.isArray(node.children) ? node.children : []);
    return true;
  });
  local.favorites = clean(local.favorites.filter((id) => local.nodes[id]?.kind === 'link'));
  for (const s of local.spaces) s.children = clean(s.children);
  for (const id of Object.keys(local.nodes)) if (!seen.has(id)) delete local.nodes[id];
  if (!local.spaces.some((s) => s.id === local.lastSpaceId)) local.lastSpaceId = local.spaces[0].id;
  return local;
}

export function normalizeSession(raw) {
  return { ...createInitialSession(), ...(raw || {}) };
}

// ---------------------------------------------------------------------------------------------
// Tree helpers. A container is 'favorites', 'space:<id>' or 'folder:<id>'.

export function childrenOf(local, container) {
  if (container === 'favorites') return local.favorites;
  const [kind, id] = splitContainer(container);
  if (kind === 'space') return local.spaces.find((s) => s.id === id)?.children ?? null;
  if (kind === 'folder') {
    const node = local.nodes[id];
    return node && node.kind === 'folder' ? node.children : null;
  }
  return null;
}

function splitContainer(container) {
  const i = container.indexOf(':');
  return i === -1 ? [container, ''] : [container.slice(0, i), container.slice(i + 1)];
}

export function locate(local, nodeId) {
  if (local.favorites.includes(nodeId)) return { container: 'favorites', index: local.favorites.indexOf(nodeId) };
  for (const s of local.spaces) {
    const found = findIn(local, s.children, `space:${s.id}`, nodeId);
    if (found) return { ...found, spaceId: s.id };
  }
  return null;
}

function findIn(local, list, container, nodeId) {
  const index = list.indexOf(nodeId);
  if (index !== -1) return { container, index };
  for (const id of list) {
    const node = local.nodes[id];
    if (node?.kind === 'folder') {
      const found = findIn(local, node.children, `folder:${id}`, nodeId);
      if (found) return found;
    }
  }
  return null;
}

/** The Space a node lives in, or null for favorites. */
export function spaceOfNode(local, nodeId) {
  return locate(local, nodeId)?.spaceId ?? null;
}

export function descendants(local, nodeId) {
  const out = [nodeId];
  const node = local.nodes[nodeId];
  if (node?.kind === 'folder') for (const c of node.children) out.push(...descendants(local, c));
  return out;
}

function detach(local, nodeId) {
  const loc = locate(local, nodeId);
  if (!loc) return null;
  childrenOf(local, loc.container).splice(loc.index, 1);
  return loc;
}

function insertAt(list, index, id) {
  const i = index === undefined || index === null || index < 0 || index > list.length ? list.length : index;
  list.splice(i, 0, id);
}

function canMoveInto(local, nodeId, container) {
  const list = childrenOf(local, container);
  if (!list) return false;
  const node = local.nodes[nodeId];
  if (container === 'favorites' && node?.kind !== 'link') return false;
  if (container.startsWith('folder:')) {
    const target = container.slice(7);
    if (descendants(local, nodeId).includes(target)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------------------------
// Live-tab helpers.

export function tabMap(tabs) {
  const map = new Map();
  for (const t of tabs || []) map.set(t.id, t);
  return map;
}

export function boundTab(session, nodeId, tabsById) {
  const tabId = session.bindings[nodeId];
  return tabId !== undefined ? tabsById.get(tabId) ?? null : null;
}

export function nodeForTab(session, tabId) {
  for (const [nodeId, id] of Object.entries(session.bindings)) if (id === tabId) return nodeId;
  return null;
}

export function windowSpaceId(local, session, windowId) {
  const id = session.windowSpace[windowId];
  if (id && local.spaces.some((s) => s.id === id)) return id;
  return local.lastSpaceId && local.spaces.some((s) => s.id === local.lastSpaceId) ? local.lastSpaceId : local.spaces[0].id;
}

export function tabSpaceId(local, session, tab) {
  const id = session.tabSpace[tab.id];
  if (id && local.spaces.some((s) => s.id === id)) return id;
  return windowSpaceId(local, session, tab.windowId);
}

/** Tabs in a window that belong to the Today list of a Space (not bound to a saved item). */
export function todayTabs(local, session, tabs, windowId, spaceId) {
  const bound = new Set(Object.values(session.bindings));
  const inSpace = tabs.filter((t) => t.windowId === windowId && !bound.has(t.id) && tabSpaceId(local, session, t) === spaceId);
  const order = session.todayOrder[spaceId] || [];
  const rank = new Map(order.map((id, i) => [id, i]));
  return inSpace.sort((a, b) => {
    const ra = rank.has(a.id) ? rank.get(a.id) : Infinity;
    const rb = rank.has(b.id) ? rank.get(b.id) : Infinity;
    if (ra !== rb) return ra - rb;
    return local.settings.newTabsOnTop ? b.index - a.index : a.index - b.index;
  });
}

function removeTabFromToday(session, tabId) {
  for (const key of Object.keys(session.todayOrder)) {
    session.todayOrder[key] = session.todayOrder[key].filter((id) => id !== tabId);
  }
  for (const key of Object.keys(session.groups)) {
    session.groups[key] = session.groups[key]
      .map((g) => ({ ...g, tabIds: g.tabIds.filter((id) => id !== tabId) }))
      .filter((g) => g.tabIds.length > 0 || g.custom);
  }
}

/**
 * Put a tab into a Space's Today list. Position is either relative to another Today tab
 * ({ targetTabId, after }), which also joins that tab's group, or an index in the loose list,
 * optionally appended to a group ({ groupId }).
 */
function placeInToday(session, spaceId, tabId, where = {}) {
  removeTabFromToday(session, tabId);
  session.tabSpace[tabId] = spaceId;
  const order = (session.todayOrder[spaceId] ||= []);
  const groups = session.groups[spaceId] || [];
  const { targetTabId, after = false, groupId, index } = where;
  if (targetTabId !== undefined && targetTabId !== null && targetTabId !== tabId) {
    const at = order.indexOf(targetTabId);
    insertAt(order, at === -1 ? 0 : at + (after ? 1 : 0), tabId);
    const group = groups.find((g) => g.tabIds.includes(targetTabId));
    if (group) {
      const gi = group.tabIds.indexOf(targetTabId);
      group.tabIds.splice(gi + (after ? 1 : 0), 0, tabId);
    }
    return;
  }
  const group = groupId ? groups.find((g) => g.id === groupId) : null;
  if (group) {
    const last = group.tabIds[group.tabIds.length - 1];
    const at = last !== undefined ? order.indexOf(last) + 1 : order.length;
    insertAt(order, at, tabId);
    group.tabIds.push(tabId);
    return;
  }
  insertAt(order, index ?? 0, tabId);
}

function archiveEntry(tab, spaceId, reason, now) {
  return { id: uid(), url: tab.url, title: tab.title || tab.url, spaceId, archivedAt: now, reason };
}

export function addToArchive(local, entries) {
  const fresh = entries.filter((e) => e.url && !isBlankUrl(e.url));
  if (!fresh.length) return;
  // Re-archiving a page replaces its older entry so the archive does not fill with duplicates.
  const urls = new Set(fresh.map((e) => e.url));
  local.archive = [...fresh, ...local.archive.filter((e) => !urls.has(e.url))].slice(0, MAX_ARCHIVE);
}

export function pruneArchive(local, now) {
  const days = local.settings.archiveRetentionDays;
  if (!days) return false;
  const cutoff = now - days * DAY;
  const before = local.archive.length;
  local.archive = local.archive.filter((e) => e.archivedAt >= cutoff);
  return local.archive.length !== before;
}

function linkFromTab(tab) {
  return { id: uid(), kind: 'link', title: tab.title || tab.url, url: tab.url, createdAt: Date.now() };
}

// ---------------------------------------------------------------------------------------------
// The reducer.

/**
 * @param {object} local
 * @param {object} session
 * @param {{type: string}} action
 * @param {{now: number, tabs: chrome.tabs.Tab[], windowId?: number}} ctx
 * @returns {{local, session, effects: object[], result?: any, toast?: string, undoable?: boolean}}
 */
export function apply(localIn, sessionIn, action, ctx) {
  const local = structuredClone(localIn);
  const session = structuredClone(sessionIn);
  const effects = [];
  const now = ctx.now ?? Date.now();
  const tabs = ctx.tabs || [];
  const tabsById = tabMap(tabs);
  const windowId = ctx.windowId;
  const out = (extra = {}) => ({ local, session, effects, ...extra });
  const closeTabs = (list, reason, record = true) => {
    const valid = list.filter(Boolean);
    if (!valid.length) return;
    if (record) addToArchive(local, valid.map((t) => archiveEntry(t, tabSpaceId(local, session, t), reason, now)));
    effects.push({ type: 'close', tabs: valid.map((t) => ({ id: t.id, url: t.url, title: t.title, windowId: t.windowId, nodeId: nodeForTab(session, t.id), spaceId: tabSpaceId(local, session, t) })) });
    for (const t of valid) {
      removeTabFromToday(session, t.id);
      const nodeId = nodeForTab(session, t.id);
      if (nodeId) delete session.bindings[nodeId];
    }
  };

  switch (action.type) {
    // ----- Saved items -------------------------------------------------------------------------
    case 'openNode': {
      const node = local.nodes[action.nodeId];
      if (!node || node.kind !== 'link') return out();
      const tab = boundTab(session, node.id, tabsById);
      if (tab) effects.push({ type: 'activate', tabId: tab.id, windowId: tab.windowId });
      else {
        delete session.bindings[node.id];
        effects.push({ type: 'open', url: node.url, nodeId: node.id, windowId, active: action.background !== true });
      }
      return out();
    }

    case 'closeNodeTab': {
      const tab = boundTab(session, action.nodeId, tabsById);
      if (tab) closeTabs([tab], 'closed', false);
      delete session.bindings[action.nodeId];
      return out();
    }

    case 'resetNode': {
      const node = local.nodes[action.nodeId];
      const tab = node && boundTab(session, node.id, tabsById);
      if (tab) effects.push({ type: 'navigate', tabId: tab.id, url: node.url });
      return out();
    }

    case 'updateNodeUrl': {
      // "Use current page as the saved URL" for a pinned item that navigated elsewhere.
      const node = local.nodes[action.nodeId];
      const tab = node && boundTab(session, node.id, tabsById);
      if (tab && tab.url) {
        node.url = tab.url;
        if (!node.customTitle) node.title = tab.title || tab.url;
      }
      return out();
    }

    case 'renameNode': {
      const node = local.nodes[action.nodeId];
      if (!node) return out();
      const title = (action.title || '').trim();
      if (node.kind === 'folder') node.title = title || 'Untitled folder';
      else if (title) { node.title = title; node.customTitle = true; }
      else { node.customTitle = false; const tab = boundTab(session, node.id, tabsById); node.title = tab?.title || node.title; }
      return out();
    }

    case 'createFolder': {
      const container = action.container || `space:${windowSpaceId(local, session, windowId)}`;
      const list = childrenOf(local, container);
      if (!list || container === 'favorites') return out();
      const folder = { id: uid(), kind: 'folder', title: action.title || 'New folder', children: [], collapsed: false, createdAt: now };
      local.nodes[folder.id] = folder;
      insertAt(list, action.index ?? 0, folder.id);
      return out({ result: folder.id });
    }

    case 'toggleFolder': {
      const node = local.nodes[action.nodeId];
      if (node?.kind === 'folder') node.collapsed = action.collapsed ?? !node.collapsed;
      return out();
    }

    case 'moveNode': {
      const { nodeId, container, index } = action;
      if (!local.nodes[nodeId] || !canMoveInto(local, nodeId, container)) return out();
      // Favorites are global; an item moved there keeps its live tab binding.
      const from = locate(local, nodeId);
      let target = index;
      if (from && from.container === container && target !== undefined && target > from.index) target -= 1;
      detach(local, nodeId);
      insertAt(childrenOf(local, container), target, nodeId);
      return out();
    }

    case 'deleteNode': {
      const ids = descendants(local, action.nodeId).filter((id) => local.nodes[id]);
      if (!ids.length) return out();
      const open = ids.map((id) => boundTab(session, id, tabsById)).filter(Boolean);
      if (action.keepTabs) {
        const spaceId = spaceOfNode(local, action.nodeId) ?? windowSpaceId(local, session, windowId);
        for (const t of open) { delete session.bindings[nodeForTab(session, t.id)]; placeInToday(session, spaceId, t.id, { index: 0 }); }
      } else closeTabs(open, 'closed');
      detach(local, action.nodeId);
      for (const id of ids) { delete local.nodes[id]; delete session.bindings[id]; }
      const node = localIn.nodes[action.nodeId];
      return out({ undoable: true, toast: `Deleted “${node.title}”` });
    }

    case 'saveUrl': {
      // From the page/link context menu: save a URL without needing an open tab.
      const container = action.container || `space:${windowSpaceId(local, session, windowId)}`;
      const list = childrenOf(local, container);
      if (!list || !action.url) return out();
      const node = { id: uid(), kind: 'link', title: action.title || action.url, url: action.url, createdAt: now };
      local.nodes[node.id] = node;
      insertAt(list, action.index, node.id);
      if (action.tabId !== undefined && tabsById.has(action.tabId) && !nodeForTab(session, action.tabId)) {
        removeTabFromToday(session, action.tabId);
        session.bindings[node.id] = action.tabId;
      }
      return out({ result: node.id, toast: container === 'favorites' ? 'Added to favorites' : 'Pinned' });
    }

    case 'duplicateNode': {
      const node = local.nodes[action.nodeId];
      const loc = locate(local, action.nodeId);
      if (!node || node.kind !== 'link' || !loc) return out();
      const copy = { ...structuredClone(node), id: uid(), createdAt: now };
      local.nodes[copy.id] = copy;
      insertAt(childrenOf(local, loc.container), loc.index + 1, copy.id);
      return out({ result: copy.id });
    }

    case 'moveNodeToSpace': {
      const space = local.spaces.find((s) => s.id === action.spaceId);
      if (!space || !local.nodes[action.nodeId]) return out();
      detach(local, action.nodeId);
      space.children.push(action.nodeId);
      return out({ toast: `Moved to ${space.name}` });
    }

    // ----- Live tabs -----------------------------------------------------------------------------
    case 'pinTab': {
      // Save a Today tab as a pinned item / favorite / into a folder, keeping the tab open.
      const tab = tabsById.get(action.tabId);
      if (!tab || !tab.url) return out();
      const container = action.container || `space:${tabSpaceId(local, session, tab)}`;
      const list = childrenOf(local, container);
      if (!list) return out();
      const existing = nodeForTab(session, tab.id);
      if (existing) {
        if (canMoveInto(local, existing, container)) {
          detach(local, existing);
          insertAt(childrenOf(local, container), action.index, existing);
        }
        return out({ result: existing });
      }
      const node = linkFromTab(tab);
      node.createdAt = now;
      local.nodes[node.id] = node;
      insertAt(list, action.index, node.id);
      removeTabFromToday(session, tab.id);
      session.bindings[node.id] = tab.id;
      return out({ result: node.id });
    }

    case 'unpinNode': {
      // Saved item -> Today. If it is open, the tab moves to Today; otherwise it is opened there.
      const node = local.nodes[action.nodeId];
      if (!node || node.kind !== 'link') return out();
      const spaceId = action.spaceId || spaceOfNode(local, node.id) || windowSpaceId(local, session, windowId);
      const tab = boundTab(session, node.id, tabsById);
      detach(local, node.id);
      delete local.nodes[node.id];
      delete session.bindings[node.id];
      if (tab) placeInToday(session, spaceId, tab.id, { targetTabId: action.targetTabId, after: action.after, groupId: action.groupId, index: action.index ?? 0 });
      else effects.push({ type: 'open', url: node.url, windowId, spaceId, todayIndex: action.index ?? 0, active: false });
      return out();
    }

    case 'moveTodayTab': {
      const tab = tabsById.get(action.tabId);
      if (!tab) return out();
      const spaceId = action.spaceId || tabSpaceId(local, session, tab);
      // Make the order list complete first so relative positions are stable.
      const visible = todayTabs(local, session, tabs, tab.windowId, spaceId).map((t) => t.id);
      session.todayOrder[spaceId] = visible;
      placeInToday(session, spaceId, tab.id, { targetTabId: action.targetTabId, after: action.after, groupId: action.groupId, index: action.index });
      return out();
    }

    case 'moveTabToSpace': {
      const tab = tabsById.get(action.tabId);
      const space = local.spaces.find((s) => s.id === action.spaceId);
      if (!tab || !space) return out();
      const nodeId = nodeForTab(session, tab.id);
      if (nodeId) return out();
      placeInToday(session, space.id, tab.id, { index: 0 });
      return out({ toast: `Moved to ${space.name}` });
    }

    case 'activateTab': {
      const tab = tabsById.get(action.tabId);
      if (tab) effects.push({ type: 'activate', tabId: tab.id, windowId: tab.windowId });
      return out();
    }

    case 'closeTab':
    case 'archiveTab': {
      const tab = tabsById.get(action.tabId);
      if (tab) closeTabs([tab], action.type === 'archiveTab' ? 'manual' : 'closed');
      return out();
    }

    case 'clearToday': {
      const spaceId = action.spaceId || windowSpaceId(local, session, windowId);
      const list = todayTabs(local, session, tabs, windowId, spaceId).filter((t) => !t.pinned);
      if (!list.length) return out();
      closeTabs(list, 'cleared');
      session.groups[spaceId] = [];
      return out({ undoable: true, toast: `Cleared ${list.length} tab${list.length === 1 ? '' : 's'}` });
    }

    case 'autoArchive': {
      const list = (action.tabIds || []).map((id) => tabsById.get(id)).filter(Boolean);
      closeTabs(list, 'auto');
      pruneArchive(local, now);
      return out();
    }

    case 'newTab': {
      effects.push({ type: 'open', url: action.url, windowId, spaceId: windowSpaceId(local, session, windowId), todayIndex: 0, active: true });
      return out();
    }

    // ----- Tidy groups ---------------------------------------------------------------------------
    case 'setGroups': {
      const spaceId = action.spaceId;
      session.groups[spaceId] = action.groups;
      if (action.order) session.todayOrder[spaceId] = action.order;
      return out({ undoable: !!action.undoable, toast: action.toast });
    }

    case 'renameGroup':
    case 'toggleGroup':
    case 'ungroup':
    case 'closeGroup':
    case 'groupToFolder': {
      const spaceId = action.spaceId;
      const groups = session.groups[spaceId] || [];
      const group = groups.find((g) => g.id === action.groupId);
      if (!group) return out();
      if (action.type === 'renameGroup') { group.name = (action.name || '').trim() || group.name; group.custom = true; }
      if (action.type === 'toggleGroup') group.collapsed = !group.collapsed;
      if (action.type === 'ungroup') session.groups[spaceId] = groups.filter((g) => g !== group);
      if (action.type === 'closeGroup') {
        closeTabs(group.tabIds.map((id) => tabsById.get(id)), 'cleared');
        session.groups[spaceId] = (session.groups[spaceId] || []).filter((g) => g.id !== group.id);
        return out({ undoable: true, toast: `Closed “${group.name}”` });
      }
      if (action.type === 'groupToFolder') {
        const folder = { id: uid(), kind: 'folder', title: group.name, children: [], collapsed: false, createdAt: now };
        local.nodes[folder.id] = folder;
        const space = local.spaces.find((s) => s.id === spaceId) || local.spaces[0];
        space.children.push(folder.id);
        for (const tabId of group.tabIds) {
          const tab = tabsById.get(tabId);
          if (!tab?.url) continue;
          const node = linkFromTab(tab);
          local.nodes[node.id] = node;
          folder.children.push(node.id);
          session.bindings[node.id] = tab.id;
        }
        for (const tabId of group.tabIds) removeTabFromToday(session, tabId);
        session.groups[spaceId] = (session.groups[spaceId] || []).filter((g) => g.id !== group.id);
        return out({ result: folder.id, toast: `Saved “${group.name}” as a folder` });
      }
      return out();
    }

    // ----- Spaces --------------------------------------------------------------------------------
    case 'createSpace': {
      const color = action.color || Object.keys(SPACE_COLORS)[local.spaces.length % Object.keys(SPACE_COLORS).length];
      const space = createSpace({ name: action.name || 'New space', icon: action.icon || SPACE_ICONS[local.spaces.length % SPACE_ICONS.length], color });
      local.spaces.push(space);
      if (windowId !== undefined) session.windowSpace[windowId] = space.id;
      local.lastSpaceId = space.id;
      return out({ result: space.id });
    }

    case 'updateSpace': {
      const space = local.spaces.find((s) => s.id === action.spaceId);
      if (!space) return out();
      if (action.name !== undefined) space.name = action.name.trim() || space.name;
      if (action.icon) space.icon = action.icon;
      if (action.color && SPACE_COLORS[action.color] !== undefined) space.color = action.color;
      return out();
    }

    case 'switchSpace': {
      if (!local.spaces.some((s) => s.id === action.spaceId)) return out();
      if (windowId !== undefined) session.windowSpace[windowId] = action.spaceId;
      local.lastSpaceId = action.spaceId;
      // Like turning to another desk: bring back the tab you last used in that Space.
      const active = tabs.find((t) => t.active && t.windowId === windowId);
      const activeNode = active ? nodeForTab(session, active.id) : null;
      const activeIsFavorite = activeNode && local.favorites.includes(activeNode);
      const inSpace = (t) => {
        const nodeId = nodeForTab(session, t.id);
        if (nodeId) return spaceOfNode(local, nodeId) === action.spaceId;
        return tabSpaceId(local, session, t) === action.spaceId;
      };
      if (active && !activeIsFavorite && !inSpace(active)) {
        const used = (t) => Math.max(t.lastAccessed || 0, session.lastActive[t.id] || 0);
        const best = tabs.filter((t) => t.windowId === windowId && !t.pinned && inSpace(t)).sort((a, b) => used(b) - used(a))[0];
        if (best) effects.push({ type: 'activate', tabId: best.id, windowId });
      }
      return out();
    }

    case 'moveSpace': {
      const from = local.spaces.findIndex((s) => s.id === action.spaceId);
      if (from === -1) return out();
      const [space] = local.spaces.splice(from, 1);
      const to = Math.max(0, Math.min(local.spaces.length, action.index));
      local.spaces.splice(to, 0, space);
      return out();
    }

    case 'deleteSpace': {
      if (local.spaces.length <= 1) return out({ toast: 'You need at least one space' });
      const idx = local.spaces.findIndex((s) => s.id === action.spaceId);
      if (idx === -1) return out();
      const space = local.spaces[idx];
      const fallback = local.spaces[idx === 0 ? 1 : idx - 1];
      // Saved items are deleted with the space; their open tabs move to the neighbour's Today.
      const ids = space.children.flatMap((id) => descendants(local, id));
      for (const id of ids) {
        const tabId = session.bindings[id];
        if (tabId !== undefined && tabsById.has(tabId)) placeInToday(session, fallback.id, tabId, { index: 0 });
        delete session.bindings[id];
        delete local.nodes[id];
      }
      for (const [tabId, sId] of Object.entries(session.tabSpace)) if (sId === space.id) session.tabSpace[tabId] = fallback.id;
      session.todayOrder[fallback.id] = [...(session.todayOrder[space.id] || []), ...(session.todayOrder[fallback.id] || [])];
      delete session.todayOrder[space.id];
      delete session.groups[space.id];
      for (const [w, sId] of Object.entries(session.windowSpace)) if (sId === space.id) session.windowSpace[w] = fallback.id;
      local.spaces.splice(idx, 1);
      if (local.lastSpaceId === space.id) local.lastSpaceId = fallback.id;
      return out({ undoable: true, toast: `Deleted space “${space.name}”` });
    }

    // ----- Archive -------------------------------------------------------------------------------
    case 'restoreArchived': {
      const entry = local.archive.find((e) => e.id === action.id);
      if (!entry) return out();
      local.archive = local.archive.filter((e) => e.id !== entry.id);
      const spaceId = local.spaces.some((s) => s.id === entry.spaceId) ? entry.spaceId : windowSpaceId(local, session, windowId);
      effects.push({ type: 'open', url: entry.url, windowId, spaceId, todayIndex: 0, active: action.background !== true });
      return out();
    }

    case 'deleteArchived': {
      local.archive = local.archive.filter((e) => e.id !== action.id);
      return out();
    }

    case 'clearArchive': {
      if (!local.archive.length) return out();
      local.archive = [];
      return out({ undoable: true, toast: 'Archive cleared' });
    }

    // ----- Settings & data -----------------------------------------------------------------------
    case 'updateSettings': {
      local.settings = { ...local.settings, ...action.patch };
      if ('archiveRetentionDays' in action.patch) pruneArchive(local, now);
      return out();
    }

    case 'importData': {
      const next = normalizeLocal(action.data);
      return { local: next, session: { ...createInitialSession(), lastActive: session.lastActive, tabSpace: {}, windowSpace: {} }, effects, undoable: true, toast: 'Backup imported' };
    }

    default:
      return out();
  }
}

// ---------------------------------------------------------------------------------------------
// Events from Chrome (not user actions). Also pure.

export function onTabCreated(local, session, tab, { now = Date.now() } = {}) {
  const s = structuredClone(session);
  if (s.tabSpace[tab.id]) return s; // already placed (e.g. Bend opened it into a specific Space)
  let spaceId = windowSpaceId(local, s, tab.windowId);
  const opener = tab.openerTabId !== undefined ? tab.openerTabId : null;
  if (opener !== null && s.tabSpace[opener] && local.spaces.some((sp) => sp.id === s.tabSpace[opener])) spaceId = s.tabSpace[opener];
  s.tabSpace[tab.id] = spaceId;
  const order = (s.todayOrder[spaceId] ||= []);
  if (!order.includes(tab.id)) {
    if (local.settings.newTabsOnTop) order.unshift(tab.id);
    else order.push(tab.id);
  }
  s.lastActive[tab.id] = now;
  return s;
}

export function onTabRemoved(session, tabId) {
  const s = structuredClone(session);
  delete s.tabSpace[tabId];
  delete s.lastActive[tabId];
  removeTabFromToday(s, tabId);
  for (const [nodeId, id] of Object.entries(s.bindings)) if (id === tabId) delete s.bindings[nodeId];
  return s;
}

/** After a restart tab ids are new: re-attach saved items to open tabs with the same URL. */
export function rebind(local, session, tabs) {
  const s = structuredClone(session);
  const live = new Set(tabs.map((t) => t.id));
  for (const [nodeId, tabId] of Object.entries(s.bindings)) if (!live.has(tabId) || !local.nodes[nodeId]) delete s.bindings[nodeId];
  const taken = new Set(Object.values(s.bindings));
  for (const node of Object.values(local.nodes)) {
    if (node.kind !== 'link' || s.bindings[node.id] !== undefined) continue;
    const match = tabs.find((t) => !taken.has(t.id) && t.url && sameDestination(t.url, node.url));
    if (match) { s.bindings[node.id] = match.id; taken.add(match.id); }
  }
  for (const key of Object.keys(s.tabSpace)) if (!live.has(Number(key))) delete s.tabSpace[key];
  // Tabs Bend has never seen (open before install, or restored on startup) join their window's
  // current Space, so they don't drift into whichever Space is shown next.
  for (const t of tabs) if (!s.tabSpace[t.id] && !taken.has(t.id)) s.tabSpace[t.id] = windowSpaceId(local, s, t.windowId);
  for (const key of Object.keys(s.lastActive)) if (!live.has(Number(key))) delete s.lastActive[key];
  for (const key of Object.keys(s.todayOrder)) s.todayOrder[key] = s.todayOrder[key].filter((id) => live.has(id));
  for (const key of Object.keys(s.groups)) {
    s.groups[key] = s.groups[key].map((g) => ({ ...g, tabIds: g.tabIds.filter((id) => live.has(id)) })).filter((g) => g.tabIds.length);
  }
  return s;
}

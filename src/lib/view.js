// Turn state + live tabs into exactly what the sidebar renders. Pure.
import { boundTab, tabMap, todayTabs, windowSpaceId, tabSpaceId } from './state.js';
import { sameDestination } from './url.js';

export function buildView({ local, session, tabs, windowId }) {
  const tabsById = tabMap(tabs);
  const spaceId = windowSpaceId(local, session, windowId);
  const space = local.spaces.find((s) => s.id === spaceId);
  const activeTab = tabs.find((t) => t.active && t.windowId === windowId) || null;
  const bound = new Set(Object.values(session.bindings));

  const item = (nodeId, depth) => {
    const node = local.nodes[nodeId];
    if (!node) return null;
    if (node.kind === 'folder') {
      const children = node.children.map((c) => item(c, depth + 1)).filter(Boolean);
      const containsActive = children.some((c) => c.isActive || c.containsActive);
      return { node, depth, children, containsActive, openCount: children.reduce((n, c) => n + (c.tab ? 1 : 0) + (c.openCount || 0), 0) };
    }
    const tab = boundTab(session, nodeId, tabsById);
    // A saved item never changes when you browse inside its tab: while the tab is away from the
    // saved page the row keeps the saved title and shows where the tab is now beside it.
    const navigatedAway = !!tab && !!tab.url && !sameDestination(tab.url, node.url) && !tab.url.startsWith('chrome-error');
    return {
      node,
      depth,
      tab,
      isActive: !!tab && tab.id === activeTab?.id,
      title: node.customTitle || navigatedAway ? node.title : tab?.title || node.title,
      navigatedAway,
      currentTitle: navigatedAway ? tab.title || tab.url : null,
    };
  };

  const favorites = local.favorites.map((id) => item(id, 0)).filter(Boolean);
  const tree = (space?.children || []).map((id) => item(id, 0)).filter(Boolean);

  const today = todayTabs(local, session, tabs, windowId, spaceId).filter((t) => !t.pinned);
  const chromePinned = todayTabs(local, session, tabs, windowId, spaceId).filter((t) => t.pinned);
  const groups = (session.groups[spaceId] || [])
    .map((g) => ({ group: g, tabs: g.tabIds.map((id) => tabsById.get(id)).filter((t) => t && today.includes(t)) }))
    .filter((g) => g.tabs.length || g.group.custom);
  const inGroup = new Set(groups.flatMap((g) => g.tabs.map((t) => t.id)));
  const loose = today.filter((t) => !inGroup.has(t.id));

  // How many Today tabs each Space has in this window, for the switcher badges.
  const counts = {};
  for (const t of tabs) {
    if (t.windowId !== windowId || bound.has(t.id)) continue;
    const sId = tabSpaceId(local, session, t);
    counts[sId] = (counts[sId] || 0) + 1;
  }

  return {
    space,
    spaceId,
    spaces: local.spaces.map((s) => ({ ...s, todayCount: counts[s.id] || 0 })),
    activeTab,
    activeNodeId: activeTab ? Object.keys(session.bindings).find((k) => session.bindings[k] === activeTab.id) ?? null : null,
    favorites,
    tree,
    today: { loose, groups, chromePinned, all: today },
  };
}

/** Flatten the visible rows (respecting collapsed folders/groups) for keyboard navigation. */
export function visibleRowKeys(view) {
  const keys = [];
  for (const f of view.favorites) keys.push(`node:${f.node.id}`);
  const walk = (items) => {
    for (const it of items) {
      keys.push(`node:${it.node.id}`);
      if (it.children && !it.node.collapsed) walk(it.children);
    }
  };
  walk(view.tree);
  for (const t of view.today.loose) keys.push(`tab:${t.id}`);
  for (const g of view.today.groups) {
    keys.push(`group:${g.group.id}`);
    if (!g.group.collapsed) for (const t of g.tabs) keys.push(`tab:${t.id}`);
  }
  return keys;
}

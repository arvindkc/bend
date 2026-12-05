// Bend service worker: the single writer of Bend's state.
//
// The side panel (one per window) sends actions here; this worker applies them with the pure
// reducer in lib/state.js, saves the result, and carries out the tab effects. Every change goes
// through one queue, so two windows or a burst of tab events can never interleave writes.

import {
  apply, normalizeLocal, normalizeSession, onTabCreated, onTabRemoved, rebind,
  todayTabs, windowSpaceId, nodeForTab, spaceOfNode, tabSpaceId, uid, locate,
} from './lib/state.js';
import { dueForArchive } from './lib/archive.js';
import { tidyWindow } from './lib/tidy.js';

const ARCHIVE_ALARM = 'bend-archive-sweep';
const UNDO_WINDOW_MS = 15000;

let local = null;
let session = null;
let undo = null; // { id, at, local, session, closed: [...] }
let chain = Promise.resolve();

function enqueue(fn) {
  const run = chain.then(async () => {
    await ensureLoaded();
    return fn();
  });
  chain = run.catch((err) => console.error('[Bend]', err));
  return run;
}

async function ensureLoaded() {
  if (local && session) return;
  const [{ state }, { session: s }] = await Promise.all([
    chrome.storage.local.get('state'),
    chrome.storage.session.get('session'),
  ]);
  local = normalizeLocal(state);
  session = normalizeSession(s);
}

async function save({ l = true, s = true } = {}) {
  const writes = [];
  if (l) writes.push(chrome.storage.local.set({ state: local }));
  if (s) writes.push(chrome.storage.session.set({ session }));
  await Promise.all(writes);
}

async function allTabs() {
  return chrome.tabs.query({});
}

// ---------------------------------------------------------------------------------------------
// Effects

async function runEffects(effects) {
  const closed = [];
  for (const fx of effects) {
    try {
      if (fx.type === 'activate') {
        await chrome.tabs.update(fx.tabId, { active: true });
        if (fx.windowId !== undefined) await chrome.windows.update(fx.windowId, { focused: true }).catch(() => {});
      } else if (fx.type === 'navigate') {
        await chrome.tabs.update(fx.tabId, { url: fx.url, active: true });
      } else if (fx.type === 'open') {
        await openTab(fx);
      } else if (fx.type === 'close') {
        await closeTabsSafely(fx.tabs.map((t) => t.id));
        closed.push(...fx.tabs);
      }
    } catch (err) {
      console.warn('[Bend] effect failed', fx, err);
    }
  }
  return closed;
}

async function openTab({ url, nodeId, windowId, spaceId, todayIndex, active = true, splitWithTabId }) {
  const props = { active };
  if (url) props.url = url;
  if (splitWithTabId !== undefined) props.splitWithTabId = splitWithTabId; // Chrome 155+ split view
  if (windowId !== undefined && windowId !== null) props.windowId = windowId;
  let tab;
  try {
    tab = await chrome.tabs.create(props);
  } catch {
    delete props.windowId; // the window may have closed
    tab = await chrome.tabs.create(props);
  }
  if (nodeId && local.nodes[nodeId]) {
    session.bindings[nodeId] = tab.id;
    session.tabSpace[tab.id] = spaceOfNode(local, nodeId) || windowSpaceId(local, session, tab.windowId);
  } else {
    const sId = spaceId || windowSpaceId(local, session, tab.windowId);
    session.tabSpace[tab.id] = sId;
    for (const key of Object.keys(session.todayOrder)) session.todayOrder[key] = session.todayOrder[key].filter((id) => id !== tab.id);
    const order = (session.todayOrder[sId] ||= []);
    order.splice(Math.min(todayIndex ?? 0, order.length), 0, tab.id);
  }
  session.lastActive[tab.id] = Date.now();
  return tab;
}

/** Close tabs, but never leave a window with zero tabs (Chrome would close the window). */
async function closeTabsSafely(ids) {
  if (!ids.length) return;
  const tabs = await allTabs();
  const closing = new Set(ids);
  const byWindow = new Map();
  for (const t of tabs) {
    if (!byWindow.has(t.windowId)) byWindow.set(t.windowId, { total: 0, closing: 0 });
    const w = byWindow.get(t.windowId);
    w.total += 1;
    if (closing.has(t.id)) w.closing += 1;
  }
  for (const [windowId, w] of byWindow) {
    if (w.closing && w.closing === w.total) {
      const tab = await chrome.tabs.create({ windowId, active: true });
      session.tabSpace[tab.id] = windowSpaceId(local, session, windowId);
    }
  }
  await chrome.tabs.remove(ids).catch(async () => {
    for (const id of ids) await chrome.tabs.remove(id).catch(() => {});
  });
}

// ---------------------------------------------------------------------------------------------
// Dispatch

async function dispatch(action, windowId) {
  const tabs = await allTabs();
  const prev = { local, session };
  const res = apply(local, session, action, { now: Date.now(), tabs, windowId });
  local = res.local;
  session = res.session;
  const closed = await runEffects(res.effects);
  for (const t of closed) session = onTabRemoved(session, t.id);
  let undoId = null;
  // Undo restores a snapshot, so any later change to saved data makes the old snapshot unsafe.
  if (undo && !res.undoable && JSON.stringify(res.local) !== JSON.stringify(prev.local)) undo = null;
  if (res.undoable) {
    undoId = uid();
    undo = { id: undoId, at: Date.now(), local: prev.local, session: prev.session, closed, windowId };
  }
  await save();
  if (action.type === 'ungroup' || action.type === 'closeGroup' || action.type === 'groupToFolder') syncNativeGroups(windowId).catch(() => {});
  return { ok: true, result: res.result, toast: res.toast, undoId };
}

async function runUndo(id) {
  if (!undo || undo.id !== id || Date.now() - undo.at > UNDO_WINDOW_MS) return { ok: false, toast: 'Nothing to undo' };
  const record = undo;
  undo = null;
  local = record.local;
  const prevSession = record.session;
  // Reopen what the action closed, then map old tab ids to the new ones.
  const idMap = new Map();
  const live = await allTabs();
  const liveIds = new Set(live.map((t) => t.id));
  const windows = new Set(live.map((t) => t.windowId));
  session = { ...session, groups: prevSession.groups, todayOrder: prevSession.todayOrder, windowSpace: prevSession.windowSpace };
  for (const t of record.closed) {
    const nodeId = t.nodeId && local.nodes[t.nodeId] ? t.nodeId : null;
    const tab = await openTab({ url: t.url, nodeId, windowId: windows.has(t.windowId) ? t.windowId : record.windowId, spaceId: t.spaceId, active: false });
    idMap.set(t.id, tab.id);
  }
  const mapId = (id) => idMap.get(id) ?? (liveIds.has(id) ? id : null);
  for (const key of Object.keys(session.todayOrder)) session.todayOrder[key] = session.todayOrder[key].map(mapId).filter((v) => v !== null);
  for (const key of Object.keys(session.groups)) session.groups[key] = session.groups[key].map((g) => ({ ...g, tabIds: g.tabIds.map(mapId).filter((v) => v !== null) }));
  // Drop bindings to items the restored snapshot doesn't have.
  for (const nodeId of Object.keys(session.bindings)) if (!local.nodes[nodeId]) delete session.bindings[nodeId];
  for (const [nodeId, tabId] of Object.entries(prevSession.bindings)) {
    const mapped = mapId(tabId);
    if (mapped !== null && local.nodes[nodeId]) session.bindings[nodeId] = mapped;
  }
  for (const [tabId, spaceId] of Object.entries(prevSession.tabSpace)) {
    const mapped = mapId(Number(tabId));
    if (mapped !== null) session.tabSpace[mapped] = spaceId;
  }
  await save();
  return { ok: true, toast: 'Undone' };
}

// ---------------------------------------------------------------------------------------------
// Tidy

async function runTidy(windowId, spaceId) {
  const tabs = await allTabs();
  const sId = spaceId || windowSpaceId(local, session, windowId);
  const list = todayTabs(local, session, tabs, windowId, sId).filter((t) => !t.pinned);
  if (list.length < 2) return { ok: true, toast: 'Nothing to tidy yet' };
  // Only this window's tabs are regrouped; other windows showing the same Space keep theirs.
  const { groups, mineGroups, order, changed } = tidyWindow(list, session.groups[sId] || [], session.todayOrder[sId] || []);
  if (!changed) return { ok: true, toast: 'Already tidy' };
  if (local.settings.tidyUseOnDeviceAI) await nameGroupsWithAI(mineGroups, new Map(list.map((t) => [t.id, t])));
  const n = mineGroups.length;
  const res = await dispatch({ type: 'setGroups', spaceId: sId, groups, order, undoable: true, toast: `Tidied into ${n} group${n === 1 ? '' : 's'}` }, windowId);
  syncNativeGroups(windowId).catch(() => {});
  return res;
}

/** Optional: let Chrome's built-in on-device model suggest nicer group names. Never required. */
async function nameGroupsWithAI(groups, tabsById) {
  const LM = globalThis.LanguageModel;
  if (!LM || !groups.some((g) => !g.custom)) return;
  try {
    if ((await LM.availability()) !== 'available') return;
    const model = await LM.create({ initialPrompts: [{ role: 'system', content: 'You name groups of browser tabs. Reply with JSON only. Names are 1 to 3 words, Title Case, no emoji.' }] });
    const input = groups.filter((g) => !g.custom).map((g, i) => ({ i, titles: g.tabIds.slice(0, 8).map((id) => tabsById.get(id)?.title || '').filter(Boolean) }));
    const schema = { type: 'array', items: { type: 'object', properties: { i: { type: 'number' }, name: { type: 'string' } }, required: ['i', 'name'] } };
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 8000));
    const text = await Promise.race([model.prompt(`Suggest a short name for each group:\n${JSON.stringify(input)}`, { responseConstraint: schema }), timeout]);
    const names = JSON.parse(text);
    const editable = groups.filter((g) => !g.custom);
    for (const { i, name } of names) {
      const clean = String(name || '').trim().slice(0, 32);
      if (editable[i] && clean) editable[i].name = clean;
    }
    model.destroy?.();
  } catch (err) {
    console.info('[Bend] on-device naming unavailable, using local names', err?.message);
  }
}

const NATIVE_COLORS = ['blue', 'purple', 'green', 'orange', 'pink', 'cyan', 'yellow', 'red', 'grey'];

/** Optional: mirror Bend's Today groups to Chrome's native tab groups in the top strip. */
async function syncNativeGroups(windowId) {
  if (!local.settings.tidyMirrorTabGroups || !chrome.tabGroups || windowId === undefined) return;
  const sId = windowSpaceId(local, session, windowId);
  const groups = session.groups[sId] || [];
  const tabs = (await allTabs()).filter((t) => t.windowId === windowId);
  const live = new Set(tabs.map((t) => t.id));
  const inGroups = new Set();
  for (const [i, g] of groups.entries()) {
    const ids = g.tabIds.filter((id) => live.has(id));
    if (!ids.length) continue;
    ids.forEach((id) => inGroups.add(id));
    const groupId = await chrome.tabs.group({ tabIds: ids, createProperties: { windowId } });
    await chrome.tabGroups.update(groupId, { title: g.name, color: NATIVE_COLORS[i % NATIVE_COLORS.length] });
  }
  const stray = tabs.filter((t) => t.groupId !== -1 && !inGroups.has(t.id) && !t.pinned).map((t) => t.id);
  if (stray.length) await chrome.tabs.ungroup(stray).catch(() => {});
}

// ---------------------------------------------------------------------------------------------
// Auto-archive

async function sweep() {
  const tabs = await allTabs();
  // Keep active tabs' "last used" fresh. Tabs are never archived while active, and this makes
  // sure one that was active for a long time isn't archived right after you switch away, even if
  // the worker restarted in between and missed the switch.
  const now = Date.now();
  const visibleSplits = new Set(tabs.filter((t) => t.active && inSplit(t)).map((t) => t.splitViewId));
  for (const t of tabs) if (t.active || visibleSplits.has(t.splitViewId)) session.lastActive[t.id] = now;
  await save({ l: false });
  const ids = dueForArchive({ tabs, session, settings: local.settings, now: Date.now() });
  if (!ids.length) {
    const before = local.archive.length;
    const res = apply(local, session, { type: 'autoArchive', tabIds: [] }, { now: Date.now(), tabs });
    if (res.local.archive.length !== before) { local = res.local; await save({ s: false }); }
    return;
  }
  await dispatch({ type: 'autoArchive', tabIds: ids });
}

function ensureAlarm() {
  chrome.alarms.get(ARCHIVE_ALARM, (a) => {
    if (!a) chrome.alarms.create(ARCHIVE_ALARM, { periodInMinutes: 1, delayInMinutes: 1 });
  });
}

// ---------------------------------------------------------------------------------------------
// Chrome events

chrome.runtime.onInstalled.addListener(async (details) => {
  ensureAlarm();
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'bend-pin-page', title: 'Pin this page in Bend', contexts: ['page', 'action'] });
    chrome.contextMenus.create({ id: 'bend-fav-page', title: 'Add this page to Bend favorites', contexts: ['page', 'action'] });
    chrome.contextMenus.create({ id: 'bend-save-link', title: 'Pin link in Bend', contexts: ['link'] });
  });
  await enqueue(async () => {
    session = rebind(local, session, await allTabs());
    await save();
  });
  if (details.reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('src/welcome/welcome.html') }).catch(() => {});
  }
});

chrome.runtime.onStartup.addListener(() => {
  ensureAlarm();
  enqueue(async () => {
    session = rebind(local, session, await allTabs());
    await save({ l: false });
  });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ARCHIVE_ALARM) enqueue(sweep);
});

chrome.tabs.onCreated.addListener((tab) => {
  enqueue(async () => {
    session = onTabCreated(local, session, tab, { now: Date.now() });
    await save({ l: false });
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  enqueue(async () => {
    session = onTabRemoved(session, tabId);
    await save({ l: false });
  });
});

chrome.tabs.onReplaced.addListener((added, removed) => {
  enqueue(async () => {
    for (const [k, v] of Object.entries(session.bindings)) if (v === removed) session.bindings[k] = added;
    if (session.tabSpace[removed]) session.tabSpace[added] = session.tabSpace[removed];
    for (const key of Object.keys(session.todayOrder)) session.todayOrder[key] = session.todayOrder[key].map((id) => (id === removed ? added : id));
    await save({ l: false });
  });
});

chrome.tabs.onAttached.addListener((tabId, info) => {
  // A Today tab dragged to another window joins that window's current Space.
  enqueue(async () => {
    if (nodeForTab(session, tabId)) return;
    const sId = windowSpaceId(local, session, info.newWindowId);
    session.tabSpace[tabId] = sId;
    for (const key of Object.keys(session.todayOrder)) session.todayOrder[key] = session.todayOrder[key].filter((id) => id !== tabId);
    (session.todayOrder[sId] ||= []).unshift(tabId);
    await save({ l: false });
  });
});

const lastActiveByWindow = new Map();
chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  enqueue(async () => {
    const now = Date.now();
    const prevId = lastActiveByWindow.get(windowId);
    if (prevId !== undefined) session.lastActive[prevId] = now;
    lastActiveByWindow.set(windowId, tabId);
    session.lastActive[tabId] = now;
    // Follow the tab: activating a tab that lives in another Space switches the window to it.
    const nodeId = nodeForTab(session, tabId);
    let spaceId = null;
    if (nodeId) spaceId = spaceOfNode(local, nodeId); // null for favorites, which are global
    else {
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      if (tab) spaceId = tabSpaceId(local, session, tab);
    }
    let changedLocal = false;
    if (spaceId && spaceId !== windowSpaceId(local, session, windowId)) {
      session.windowSpace[windowId] = spaceId;
      local.lastSpaceId = spaceId;
      changedLocal = true;
    }
    await save({ l: changedLocal });
  });
});

chrome.windows.onRemoved.addListener((windowId) => {
  enqueue(async () => {
    delete session.windowSpace[windowId];
    lastActiveByWindow.delete(windowId);
    await save({ l: false });
  });
});

chrome.windows.onCreated.addListener((win) => {
  enqueue(async () => {
    session.windowSpace[win.id] = windowSpaceId(local, session, win.id);
    await save({ l: false });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  enqueue(async () => {
    const windowId = tab?.windowId;
    if (info.menuItemId === 'bend-save-link' && info.linkUrl) {
      return notify(await dispatch({ type: 'saveUrl', url: info.linkUrl, title: info.selectionText || info.linkUrl }, windowId));
    }
    if (!tab?.url) return;
    const container = info.menuItemId === 'bend-fav-page' ? 'favorites' : undefined;
    const existing = nodeForTab(session, tab.id);
    if (existing) {
      const res = await dispatch({ type: 'moveNode', nodeId: existing, container: container || `space:${windowSpaceId(local, session, windowId)}`, index: container ? undefined : 0 }, windowId);
      return notify({ ...res, toast: container ? 'Added to favorites' : 'Pinned' });
    }
    return notify(await dispatch({ type: 'pinTab', tabId: tab.id, container, index: container ? undefined : 0 }, windowId).then((r) => ({ ...r, toast: container ? 'Added to favorites' : 'Pinned' })));
  });
});

chrome.commands.onCommand.addListener((command, tab) => {
  const windowId = tab?.windowId;
  if (command === 'open-command-bar') {
    // sidePanel.open must run synchronously inside the user gesture.
    if (windowId !== undefined) chrome.sidePanel.open({ windowId }).catch(() => {});
    chrome.storage.session.set({ focusSearch: { windowId, at: Date.now() } });
    chrome.runtime.sendMessage({ type: 'focusSearch', windowId }).catch(() => {});
    return;
  }
  enqueue(async () => {
    if (!tab) return;
    if (command === 'pin-tab') {
      const nodeId = nodeForTab(session, tab.id);
      if (nodeId && locate(local, nodeId)?.container !== 'favorites') {
        return notify(await dispatch({ type: 'unpinNode', nodeId }, windowId).then((r) => ({ ...r, toast: 'Unpinned' })));
      }
      return notify(await dispatch({ type: 'pinTab', tabId: tab.id, index: 0 }, windowId).then((r) => ({ ...r, toast: 'Pinned' })));
    }
    if (command === 'tidy-today') return notify(await runTidy(windowId));
  });
});

function notify(res) {
  if (res?.toast) chrome.runtime.sendMessage({ type: 'toast', ...res }).catch(() => {});
  return res;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;
  const handlers = {
    dispatch: () => dispatch(msg.action, msg.windowId),
    undo: () => runUndo(msg.undoId),
    tidy: () => runTidy(msg.windowId, msg.spaceId),
    closeDuplicates: () => closeDuplicates(msg.windowId),
    split: () => openInSplit(msg),
    unsplit: () => exitSplit(msg.windowId),
    ping: async () => {
      // The panel pings on open: a cheap moment to adopt tabs Bend has not seen yet.
      session = rebind(local, session, await allTabs());
      await save({ l: false });
      return { ok: true };
    },
  };
  const handler = handlers[msg.type];
  if (!handler) return false;
  enqueue(handler).then(sendResponse, (err) => sendResponse({ ok: false, error: String(err?.message || err) }));
  return true;
});

// ---------------------------------------------------------------------------------------------
// Split view (Chrome 155+): show a tab, saved item or URL beside the current tab.

const SPLIT_SUPPORTED = typeof chrome.tabs.createSplit === 'function';
const inSplit = (t) => typeof t?.splitViewId === 'number' && t.splitViewId !== -1;

async function openInSplit({ windowId, tabId, nodeId, url }) {
  if (!SPLIT_SUPPORTED) return { ok: false, toast: 'Split view needs Chrome 155 or later' };
  const [anchor] = await chrome.tabs.query({ active: true, windowId });
  if (!anchor) return { ok: false, toast: 'No current tab to split with' };
  let target = null;
  if (tabId !== undefined) target = await chrome.tabs.get(tabId).catch(() => null);
  else if (nodeId) {
    const bound = session.bindings[nodeId];
    if (bound !== undefined) target = await chrome.tabs.get(bound).catch(() => null);
    url = url || local.nodes[nodeId]?.url;
  }
  if (target?.id === anchor.id) return { ok: false, toast: 'That is already the current tab' };
  if (target && inSplit(anchor) && target.splitViewId === anchor.splitViewId) return { ok: true };

  // A tab can only be in one split: take the current tab (and the target) out of theirs first.
  if (inSplit(anchor)) await chrome.tabs.unsplit(anchor.splitViewId).catch(() => {});
  if (inSplit(target)) await chrome.tabs.unsplit(target.splitViewId).catch(() => {});

  try {
    if (!target) {
      // Not open yet (an unloaded pinned item, an archived page or a URL): open it in the split.
      const tab = await openTab({ url, nodeId: nodeId && local.nodes[nodeId] ? nodeId : undefined, splitWithTabId: anchor.id, windowId: anchor.windowId, active: false, spaceId: windowSpaceId(local, session, windowId), todayIndex: 0 });
      await save();
      return { ok: true, result: tab.id };
    }
    // Chrome only splits adjacent tabs that share window, pinned and group state.
    if (target.windowId !== anchor.windowId) {
      target = await chrome.tabs.move(target.id, { windowId: anchor.windowId, index: anchor.index + 1 });
    }
    if (target.pinned !== anchor.pinned) target = await chrome.tabs.update(target.id, { pinned: anchor.pinned });
    if (anchor.groupId !== -1 && target.groupId !== anchor.groupId) await chrome.tabs.group({ groupId: anchor.groupId, tabIds: [target.id] });
    else if (anchor.groupId === -1 && target.groupId !== -1) await chrome.tabs.ungroup(target.id);
    const [a, t] = await Promise.all([chrome.tabs.get(anchor.id), chrome.tabs.get(target.id)]);
    if (Math.abs(a.index - t.index) !== 1) await chrome.tabs.move(t.id, { index: t.index < a.index ? a.index : a.index + 1 });
    await chrome.tabs.createSplit([anchor.id, target.id]);
    return { ok: true };
  } catch (err) {
    console.warn('[Bend] split view failed', err);
    return { ok: false, toast: `Couldn't open split view: ${err?.message || err}` };
  }
}

async function exitSplit(windowId) {
  if (!SPLIT_SUPPORTED) return { ok: false };
  const [active] = await chrome.tabs.query({ active: true, windowId });
  if (!inSplit(active)) return { ok: true, toast: 'Not in split view' };
  await chrome.tabs.unsplit(active.splitViewId);
  return { ok: true };
}

async function closeDuplicates(windowId) {
  const tabs = await allTabs();
  const sId = windowSpaceId(local, session, windowId);
  const list = todayTabs(local, session, tabs, windowId, sId);
  const bound = tabs.filter((t) => nodeForTab(session, t.id) && t.windowId === windowId);
  const seen = new Set(bound.map((t) => (t.url || '').replace(/#.*$/, '')));
  const dupes = [];
  for (const t of list) {
    const key = (t.url || '').replace(/#.*$/, '');
    if (!key) continue;
    if (seen.has(key) && !t.active) dupes.push(t.id);
    seen.add(key);
  }
  if (!dupes.length) return { ok: true, toast: 'No duplicates' };
  const res = await dispatch({ type: 'autoArchive', tabIds: dupes }, windowId);
  return { ...res, toast: `Closed ${dupes.length} duplicate${dupes.length === 1 ? '' : 's'}` };
}

// Make sure the alarm exists even if the worker was updated without onInstalled/onStartup.
ensureAlarm();

// ---------------------------------------------------------------------------------------------
// Show / hide the sidebar. The toolbar icon and its shortcut (Alt+Shift+B, changeable at
// chrome://extensions/shortcuts) toggle the panel. Chrome 142+ can close a side panel and tell
// us when one opens or closes; older versions fall back to Chrome's open-only action click.

const CAN_TOGGLE = !!(chrome.sidePanel?.close && chrome.sidePanel?.onOpened && chrome.sidePanel?.onClosed);
// Windows whose panel is open. Mirrored to session storage, because the worker can restart while
// a panel stays open (and side panel contexts don't report their window).
const openPanels = new Set();
const PANELS_KEY = 'openPanels';
let panelsLoaded = false;
const panelsReady = chrome.storage.session.get(PANELS_KEY)
  .then((r) => { (r[PANELS_KEY] || []).forEach((id) => openPanels.add(id)); })
  .catch(() => {})
  .finally(() => { panelsLoaded = true; });
const savePanels = () => chrome.storage.session.set({ [PANELS_KEY]: [...openPanels] }).catch(() => {});

if (CAN_TOGGLE) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
  chrome.sidePanel.onOpened.addListener((info) => {
    if (info.tabId !== undefined) return;
    panelsReady.then(() => { openPanels.add(info.windowId); savePanels(); });
  });
  chrome.sidePanel.onClosed.addListener((info) => {
    if (info.tabId !== undefined) return;
    panelsReady.then(() => { openPanels.delete(info.windowId); savePanels(); });
  });
  chrome.windows.onRemoved.addListener((windowId) => {
    panelsReady.then(() => { if (openPanels.delete(windowId)) savePanels(); });
  });
  chrome.action.onClicked.addListener((tab) => togglePanel(tab?.windowId));
} else {
  chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true }).catch(() => {});
}

// sidePanel.open only works synchronously inside the user gesture, so it can't wait for storage.
// If the worker just woke and hasn't read which panels are open yet, open (a no-op when the panel
// is already open), then close it once we learn it was already open.
function togglePanel(windowId) {
  if (windowId === undefined) return;
  if (!panelsLoaded) {
    chrome.sidePanel.open({ windowId }).catch(() => {});
    panelsReady.then(() => { if (openPanels.has(windowId)) closePanel(windowId); });
    return;
  }
  if (openPanels.has(windowId)) closePanel(windowId);
  else chrome.sidePanel.open({ windowId }).catch(() => {});
}

function closePanel(windowId) {
  openPanels.delete(windowId);
  savePanels();
  chrome.sidePanel.close({ windowId }).catch(() => {});
}

// Exposed for tests (Playwright evaluates in the worker).
globalThis.__bend = { togglePanel, openPanels, panelsReady, CAN_TOGGLE, enqueue, sweep, runTidy, dispatch, runUndo, openInSplit, get state() { return { local, session }; } };

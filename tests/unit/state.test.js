import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  apply, createInitialState, createInitialSession, normalizeLocal, onTabCreated, onTabRemoved, rebind,
  locate, todayTabs, childrenOf,
} from '../../src/lib/state.js';
import { buildView } from '../../src/lib/view.js';

const W = 1;
let nextTab = 100;
function tab(url, extra = {}) {
  const id = nextTab++;
  return { id, windowId: W, index: id, url, title: extra.title || url, active: false, ...extra };
}

function setup(tabs = []) {
  const local = createInitialState();
  let session = createInitialSession();
  for (const t of tabs) session = onTabCreated(local, session, t, { now: 1000 });
  return { local, session, tabs, spaceId: local.spaces[0].id };
}

function run(state, action, extraTabs) {
  const res = apply(state.local, state.session, action, { now: 5000, tabs: extraTabs || state.tabs, windowId: W });
  state.local = res.local;
  state.session = res.session;
  return res;
}

describe('pinning and favorites', () => {
  test('pinTab saves a Today tab and binds it, removing it from Today', () => {
    const a = tab('https://a.com');
    const s = setup([a]);
    const res = run(s, { type: 'pinTab', tabId: a.id });
    const nodeId = res.result;
    assert.equal(s.local.nodes[nodeId].url, 'https://a.com');
    assert.deepEqual(s.local.spaces[0].children, [nodeId]);
    assert.equal(s.session.bindings[nodeId], a.id);
    assert.equal(todayTabs(s.local, s.session, s.tabs, W, s.spaceId).length, 0);
  });

  test('pinning into favorites, then dragging back to Today keeps the tab open', () => {
    const a = tab('https://a.com');
    const s = setup([a]);
    const { result: nodeId } = run(s, { type: 'pinTab', tabId: a.id, container: 'favorites' });
    assert.deepEqual(s.local.favorites, [nodeId]);
    const res = run(s, { type: 'unpinNode', nodeId, spaceId: s.spaceId, index: 0 });
    assert.equal(res.effects.length, 0, 'no tab opened or closed');
    assert.equal(s.local.nodes[nodeId], undefined);
    assert.deepEqual(todayTabs(s.local, s.session, s.tabs, W, s.spaceId).map((t) => t.id), [a.id]);
  });

  test('openNode activates a bound tab, or opens a new one', () => {
    const a = tab('https://a.com');
    const s = setup([a]);
    const { result: nodeId } = run(s, { type: 'pinTab', tabId: a.id });
    assert.deepEqual(run(s, { type: 'openNode', nodeId }).effects, [{ type: 'activate', tabId: a.id, windowId: W }]);
    // Tab closed by the user: the pin stays and opens a fresh tab.
    s.session = onTabRemoved(s.session, a.id);
    const fx = run(s, { type: 'openNode', nodeId }, []).effects;
    assert.equal(fx[0].type, 'open');
    assert.equal(fx[0].nodeId, nodeId);
    assert.ok(s.local.nodes[nodeId], 'pinned item survives the tab closing');
  });

  test('closeNodeTab closes the tab but keeps the item and does not archive it', () => {
    const a = tab('https://a.com');
    const s = setup([a]);
    const { result: nodeId } = run(s, { type: 'pinTab', tabId: a.id });
    const res = run(s, { type: 'closeNodeTab', nodeId });
    assert.equal(res.effects[0].type, 'close');
    assert.ok(s.local.nodes[nodeId]);
    assert.equal(s.local.archive.length, 0);
    assert.equal(s.session.bindings[nodeId], undefined);
  });

  test('folders cannot go into favorites or into themselves', () => {
    const s = setup();
    const { result: f1 } = run(s, { type: 'createFolder' });
    const { result: f2 } = run(s, { type: 'createFolder', container: `folder:${f1}` });
    run(s, { type: 'moveNode', nodeId: f1, container: 'favorites' });
    assert.deepEqual(s.local.favorites, []);
    run(s, { type: 'moveNode', nodeId: f1, container: `folder:${f2}` });
    assert.equal(locate(s.local, f1).container, `space:${s.spaceId}`);
    assert.equal(locate(s.local, f2).container, `folder:${f1}`);
  });

  test('moveNode reorders within the same container accounting for removal', () => {
    const tabs = [tab('https://a.com'), tab('https://b.com'), tab('https://c.com')];
    const s = setup(tabs);
    const ids = tabs.map((t, i) => run(s, { type: 'pinTab', tabId: t.id, index: i }).result);
    assert.deepEqual(s.local.spaces[0].children, ids);
    // Drop "a" after "c" (index 3 = after the last item).
    run(s, { type: 'moveNode', nodeId: ids[0], container: `space:${s.spaceId}`, index: 3 });
    assert.deepEqual(s.local.spaces[0].children, [ids[1], ids[2], ids[0]]);
    // Drop "a" before "b" (index 0).
    run(s, { type: 'moveNode', nodeId: ids[0], container: `space:${s.spaceId}`, index: 0 });
    assert.deepEqual(s.local.spaces[0].children, ids);
  });

  test('deleteNode on a folder removes descendants, closes and archives their tabs, and is undoable', () => {
    const a = tab('https://a.com');
    const s = setup([a]);
    const { result: folder } = run(s, { type: 'createFolder' });
    const { result: link } = run(s, { type: 'pinTab', tabId: a.id, container: `folder:${folder}` });
    const res = run(s, { type: 'deleteNode', nodeId: folder });
    assert.equal(res.undoable, true);
    assert.equal(s.local.nodes[folder], undefined);
    assert.equal(s.local.nodes[link], undefined);
    assert.equal(res.effects[0].tabs[0].id, a.id);
    assert.equal(s.local.archive[0].url, 'https://a.com');
  });

  test('navigated-away pinned tabs are detected and can be reset', () => {
    const a = tab('https://a.com/home');
    const s = setup([a]);
    const { result: nodeId } = run(s, { type: 'pinTab', tabId: a.id });
    a.url = 'https://other.com/page';
    const view = buildView({ local: s.local, session: s.session, tabs: s.tabs, windowId: W });
    assert.equal(view.tree[0].navigatedAway, true);
    const fx = run(s, { type: 'resetNode', nodeId }).effects;
    assert.deepEqual(fx, [{ type: 'navigate', tabId: a.id, url: 'https://a.com/home' }]);
  });

  test('browsing inside a pinned tab never changes the saved link or title', () => {
    const a = tab('https://a.com/home', { title: 'Home' });
    const s = setup([a]);
    const { result: nodeId } = run(s, { type: 'pinTab', tabId: a.id });
    a.url = 'https://a.com/article/42';
    a.title = 'Some article';
    const view = buildView({ local: s.local, session: s.session, tabs: s.tabs, windowId: W });
    assert.equal(s.local.nodes[nodeId].url, 'https://a.com/home');
    assert.equal(view.tree[0].title, 'Home', 'row keeps the saved title');
    assert.equal(view.tree[0].currentTitle, 'Some article', 'and shows where the tab is now');
    // Close the tab: reopening goes to the saved page, not the last one visited.
    s.session = onTabRemoved(s.session, a.id);
    const fx = run(s, { type: 'openNode', nodeId }, []).effects;
    assert.equal(fx[0].type, 'open');
    assert.equal(fx[0].url, 'https://a.com/home');
  });

  test('Set to current page updates the saved link on purpose', () => {
    const a = tab('https://a.com/home', { title: 'Home' });
    const s = setup([a]);
    const { result: nodeId } = run(s, { type: 'pinTab', tabId: a.id });
    a.url = 'https://a.com/inbox';
    a.title = 'Inbox';
    run(s, { type: 'updateNodeUrl', nodeId });
    assert.equal(s.local.nodes[nodeId].url, 'https://a.com/inbox');
    assert.equal(s.local.nodes[nodeId].title, 'Inbox');
    const view = buildView({ local: s.local, session: s.session, tabs: s.tabs, windowId: W });
    assert.equal(view.tree[0].navigatedAway, false);
  });

  test('custom titles win over live tab titles, and clearing restores the live title', () => {
    const a = tab('https://a.com', { title: 'A very long page title' });
    const s = setup([a]);
    const { result: nodeId } = run(s, { type: 'pinTab', tabId: a.id });
    run(s, { type: 'renameNode', nodeId, title: 'A' });
    let view = buildView({ local: s.local, session: s.session, tabs: s.tabs, windowId: W });
    assert.equal(view.tree[0].title, 'A');
    run(s, { type: 'renameNode', nodeId, title: '  ' });
    view = buildView({ local: s.local, session: s.session, tabs: s.tabs, windowId: W });
    assert.equal(view.tree[0].title, 'A very long page title');
  });
});

describe('Today', () => {
  test('new tabs go to the top by default and to the bottom when configured', () => {
    const s = setup();
    const a = tab('https://a.com');
    const b = tab('https://b.com');
    s.session = onTabCreated(s.local, s.session, a);
    s.session = onTabCreated(s.local, s.session, b);
    assert.deepEqual(s.session.todayOrder[s.spaceId], [b.id, a.id]);
    s.local.settings.newTabsOnTop = false;
    const c = tab('https://c.com');
    s.session = onTabCreated(s.local, s.session, c);
    assert.equal(s.session.todayOrder[s.spaceId].at(-1), c.id);
  });

  test('tabs opened from another tab inherit its Space', () => {
    const s = setup();
    const { result: work } = run(s, { type: 'createSpace', name: 'Work' });
    const a = tab('https://a.com');
    s.session = onTabCreated(s.local, s.session, a); // window is now in Work
    run(s, { type: 'switchSpace', spaceId: s.spaceId });
    const child = tab('https://a.com/child', { openerTabId: a.id });
    s.session = onTabCreated(s.local, s.session, child);
    assert.equal(s.session.tabSpace[child.id], work);
  });

  test('clearToday closes and archives Today tabs only, and is undoable', () => {
    const a = tab('https://a.com');
    const b = tab('https://b.com');
    const p = tab('https://pinned.com');
    const s = setup([a, b, p]);
    run(s, { type: 'pinTab', tabId: p.id });
    const res = run(s, { type: 'clearToday', spaceId: s.spaceId });
    assert.equal(res.undoable, true);
    assert.deepEqual(res.effects[0].tabs.map((t) => t.id).sort(), [a.id, b.id].sort());
    assert.equal(s.local.archive.length, 2);
  });

  test('moveTodayTab places relative to a target and joins its group', () => {
    const [a, b, c] = [tab('https://a.com'), tab('https://b.com'), tab('https://c.com')];
    const s = setup([a, b, c]);
    s.session.groups[s.spaceId] = [{ id: 'g1', name: 'G', key: 'x', tabIds: [b.id], custom: false, collapsed: false }];
    run(s, { type: 'moveTodayTab', tabId: a.id, targetTabId: b.id, after: true });
    assert.deepEqual(s.session.groups[s.spaceId][0].tabIds, [b.id, a.id]);
    const order = s.session.todayOrder[s.spaceId];
    assert.equal(order.indexOf(a.id), order.indexOf(b.id) + 1);
  });

  test('moving a tab to another Space hides it from this Space', () => {
    const a = tab('https://a.com');
    const s = setup([a]);
    const first = s.spaceId;
    const { result: work } = run(s, { type: 'createSpace', name: 'Work' });
    run(s, { type: 'switchSpace', spaceId: first });
    run(s, { type: 'moveTabToSpace', tabId: a.id, spaceId: work });
    assert.equal(todayTabs(s.local, s.session, s.tabs, W, first).length, 0);
    assert.equal(todayTabs(s.local, s.session, s.tabs, W, work).length, 1);
  });

  test('groupToFolder saves a Tidy group as a pinned folder bound to the same tabs', () => {
    const [a, b] = [tab('https://gh.com/1'), tab('https://gh.com/2')];
    const s = setup([a, b]);
    s.session.groups[s.spaceId] = [{ id: 'g1', name: 'GitHub', key: 'gh.com', tabIds: [a.id, b.id], custom: false, collapsed: false }];
    const { result: folder } = run(s, { type: 'groupToFolder', spaceId: s.spaceId, groupId: 'g1' });
    assert.equal(s.local.nodes[folder].title, 'GitHub');
    assert.equal(s.local.nodes[folder].children.length, 2);
    assert.equal(Object.values(s.session.bindings).sort().join(), [a.id, b.id].sort().join());
    assert.deepEqual(s.session.groups[s.spaceId], []);
  });
});

describe('Spaces', () => {
  test('deleting a Space moves its open tabs to a neighbour and refuses to delete the last one', () => {
    const a = tab('https://a.com');
    const s = setup();
    const first = s.spaceId;
    const { result: work } = run(s, { type: 'createSpace', name: 'Work' });
    s.tabs = [a];
    s.session = onTabCreated(s.local, s.session, a);
    const { result: node } = run(s, { type: 'pinTab', tabId: a.id });
    assert.equal(locate(s.local, node).spaceId, work);
    run(s, { type: 'deleteSpace', spaceId: work });
    assert.equal(s.local.spaces.length, 1);
    assert.equal(s.local.nodes[node], undefined);
    assert.deepEqual(todayTabs(s.local, s.session, s.tabs, W, first).map((t) => t.id), [a.id]);
    const res = run(s, { type: 'deleteSpace', spaceId: first });
    assert.equal(s.local.spaces.length, 1);
    assert.match(res.toast, /at least one/);
  });

  test('switching Space brings back the last tab used there', () => {
    const a = tab('https://a.com', { lastAccessed: 5000 });
    const b = tab('https://b.com', { lastAccessed: 6000 });
    const s = setup([a, b]);
    const first = s.spaceId;
    run(s, { type: 'createSpace', name: 'Work' });
    const w = tab('https://work.com', { active: true, lastAccessed: 7000 });
    s.tabs = [a, b, w];
    s.session = onTabCreated(s.local, s.session, w);
    const res = run(s, { type: 'switchSpace', spaceId: first });
    assert.deepEqual(res.effects, [{ type: 'activate', tabId: b.id, windowId: W }]);
  });

  test('favorites are shared across Spaces; pinned items are not', () => {
    const [a, b] = [tab('https://a.com'), tab('https://b.com')];
    const s = setup([a, b]);
    run(s, { type: 'pinTab', tabId: a.id, container: 'favorites' });
    run(s, { type: 'pinTab', tabId: b.id });
    const { result: work } = run(s, { type: 'createSpace', name: 'Work' });
    const view = buildView({ local: s.local, session: s.session, tabs: s.tabs, windowId: W });
    assert.equal(view.favorites.length, 1);
    assert.equal(view.tree.length, 0);
  });
});

describe('archive', () => {
  test('restoreArchived reopens into the original Space and removes the entry', () => {
    const a = tab('https://a.com');
    const s = setup([a]);
    run(s, { type: 'archiveTab', tabId: a.id });
    const entry = s.local.archive[0];
    const res = run(s, { type: 'restoreArchived', id: entry.id }, []);
    assert.equal(res.effects[0].type, 'open');
    assert.equal(res.effects[0].spaceId, s.spaceId);
    assert.equal(s.local.archive.length, 0);
  });

  test('re-archiving the same URL replaces the older entry; blank tabs are not recorded', () => {
    const a = tab('https://a.com');
    const n = tab('chrome://newtab/');
    const s = setup([a, n]);
    run(s, { type: 'archiveTab', tabId: a.id });
    const a2 = tab('https://a.com');
    s.tabs = [a2, n];
    s.session = onTabCreated(s.local, s.session, a2);
    run(s, { type: 'archiveTab', tabId: a2.id });
    run(s, { type: 'archiveTab', tabId: n.id });
    assert.equal(s.local.archive.length, 1);
  });

  test('retention prunes old entries', () => {
    const s = setup();
    s.local.archive = [{ id: 'x', url: 'https://old.com', title: 'old', archivedAt: 0 }, { id: 'y', url: 'https://new.com', title: 'new', archivedAt: 1.5 * 86400000 }];
    run(s, { type: 'updateSettings', patch: { archiveRetentionDays: 1 } });
    // now = 5000ms, so nothing is old enough yet.
    assert.equal(s.local.archive.length, 2);
    const res = apply(s.local, s.session, { type: 'autoArchive', tabIds: [] }, { now: 2 * 86400000, tabs: [] });
    assert.deepEqual(res.local.archive.map((e) => e.id), ['y']);
  });
});

describe('persistence', () => {
  test('normalizeLocal repairs dangling references and duplicate placement', () => {
    const local = normalizeLocal({
      spaces: [{ id: 's1', name: 'S', children: ['n1', 'ghost', 'f1', 'f1'] }],
      favorites: ['n1', 'f1'],
      nodes: { n1: { id: 'n1', kind: 'link', url: 'https://a', title: 'a' }, f1: { id: 'f1', kind: 'folder', title: 'f', children: [] }, orphan: { id: 'orphan', kind: 'link' } },
    });
    assert.deepEqual(local.favorites, ['n1']);
    assert.deepEqual(local.spaces[0].children, ['f1']);
    assert.equal(local.nodes.orphan, undefined);
    assert.equal(local.lastSpaceId, 's1');
    assert.equal(local.settings.archiveAfterMinutes, 1440, 'defaults to 24 hours');
  });

  test('rebind re-attaches saved items to restored tabs by URL', () => {
    const s = setup();
    s.local.nodes.n1 = { id: 'n1', kind: 'link', url: 'https://mail.example.com/inbox', title: 'Mail' };
    s.local.spaces[0].children.push('n1');
    const restored = tab('https://mail.example.com/inbox/');
    const session = rebind(s.local, { ...s.session, bindings: { n1: 999 } }, [restored]);
    assert.equal(session.bindings.n1, restored.id);
  });

  test('rebind assigns unknown tabs to their window\'s current Space', () => {
    const s = setup();
    const t1 = tab('https://x.com');
    const session = rebind(s.local, s.session, [t1]);
    assert.equal(session.tabSpace[t1.id], s.spaceId);
  });

  test('importData replaces state with a normalized copy and is undoable', () => {
    const s = setup();
    const res = run(s, { type: 'importData', data: { spaces: [{ id: 'z', name: 'Imported', children: [] }], nodes: {}, favorites: [] } });
    assert.equal(res.undoable, true);
    assert.equal(s.local.spaces[0].name, 'Imported');
    assert.ok(childrenOf(s.local, 'space:z'));
  });
});

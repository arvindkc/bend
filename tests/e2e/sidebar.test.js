// End-to-end: real Chromium with Bend loaded, driven through the sidebar UI.
// Run: npm run test:e2e   (needs Playwright's Chromium; see README)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launch, openPanel, openTabs, state, sleep } from './harness.js';

let srv;
let env;
let panel;
const url = (host, t) => `https://${host}/?t=${encodeURIComponent(t)}`;

before(async () => {
  srv = await startServer();
  env = await launch({ port: srv.port });
  panel = await openPanel(env);
});

after(async () => {
  await env?.ctx.close();
  srv?.server.close();
});

async function tabsInMain() {
  return env.sw.evaluate((winId) => chrome.tabs.query({ windowId: winId }), env.winId);
}

async function waitFor(fn, label, timeout = 5000) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${label}`);
    await sleep(100);
  }
}

test('first run: the panel shows how to move Bend to the left, once', async () => {
  const tip = panel.locator('.left-tip');
  await tip.getByText('Put Bend on the left').waitFor();
  await tip.getByRole('button', { name: 'Open Chrome settings' }).click();
  await waitFor(async () => (await env.sw.evaluate(() => chrome.tabs.query({}))).some((t) => (t.pendingUrl || t.url).startsWith('chrome://settings/appearance')), 'Chrome appearance settings to open');
  await env.sw.evaluate(async () => {
    const tabs = await chrome.tabs.query({});
    await chrome.tabs.remove(tabs.filter((t) => (t.pendingUrl || t.url).startsWith('chrome://settings')).map((t) => t.id));
  });
  await tip.getByRole('button', { name: 'Not now' }).click();
  await waitFor(async () => (await panel.locator('.left-tip').count()) === 0, 'tip to go away');
  await panel.reload();
  await panel.waitForSelector('.scroll');
  await sleep(300);
  assert.equal(await panel.locator('.left-tip').count(), 0, 'stays dismissed');
});

test('show / hide: a one-time tip, a Hide button, and the toolbar icon toggles the panel', async () => {
  // After the left tip is gone, the next tip explains how to hide Bend and bring it back.
  const tip = panel.locator('.toggle-tip');
  await tip.waitFor();
  // Shows the shortcut the person has set, or where to set one if Chrome assigned none.
  const keys = await env.sw.evaluate(async () => (await chrome.commands.getAll()).find((c) => c.name === '_execute_action').shortcut);
  const text = await tip.textContent();
  if (keys) assert.ok(text.includes(keys), text);
  else assert.match(text, /Set a shortcut/);
  const hide = panel.getByRole('button', { name: 'Hide Bend' });
  assert.equal(await hide.getAttribute('title'), keys ? `Hide Bend (${keys})` : 'Hide Bend');
  await tip.getByRole('button', { name: 'Got it' }).click();
  await waitFor(async () => (await panel.locator('.toggle-tip').count()) === 0, 'toggle tip to go away');

  // Chrome 142+: the toolbar icon is handled by Bend so a second click closes the panel.
  const res = await env.sw.evaluate(async (winId) => {
    const b = globalThis.__bend;
    const behavior = await chrome.sidePanel.getPanelBehavior();
    await b.panelsReady;
    b.openPanels.add(winId);
    await chrome.storage.session.set({ openPanels: [winId] });
    b.togglePanel(winId);
    await new Promise((r) => setTimeout(r, 100));
    const saved = (await chrome.storage.session.get('openPanels')).openPanels;
    return { canToggle: b.CAN_TOGGLE, onClick: behavior.openPanelOnActionClick, stillOpen: b.openPanels.has(winId), saved };
  }, env.winId);
  assert.equal(res.canToggle, true);
  assert.equal(res.onClick, false, 'Bend handles the toolbar click itself');
  assert.equal(res.stillOpen, false, 'toggling an open panel closes it');
  assert.deepEqual(res.saved, [], 'open panels are remembered across worker restarts');
});

test('new tabs appear in Today', async () => {
  await openTabs(env, [url('alpha.example.com', 'Alpha page'), url('beta.example.com', 'Beta page')]);
  await panel.getByText('Alpha page').waitFor();
  await panel.getByText('Beta page').waitFor();
  const labels = await panel.locator('.today-list .row.tab .label').allTextContents();
  assert.ok(labels.indexOf('Beta page') < labels.indexOf('Alpha page'), 'newest first');
});

test('dragging a Today tab to the pinned area pins it', async () => {
  await panel.locator('.row.tab', { hasText: 'Alpha page' }).dragTo(panel.locator('.pinned-drop'));
  await panel.locator('.pinned .row.link', { hasText: 'Alpha page' }).waitFor();
  assert.equal(await panel.locator('.today-list .row.tab', { hasText: 'Alpha page' }).count(), 0);
  const { local } = await state(env.sw);
  assert.equal(Object.values(local.nodes).filter((n) => n.kind === 'link').length, 1);
});

test('closing a pinned tab keeps it saved, and clicking reopens it', async () => {
  const row = panel.locator('.pinned .row.link', { hasText: 'Alpha page' });
  await row.hover();
  await row.locator('button[aria-label="Close tab"]').click();
  await waitFor(async () => (await tabsInMain()).every((t) => !t.url.includes('alpha')), 'tab to close');
  await panel.locator('.pinned .row.link.unloaded').waitFor();
  await panel.locator('.pinned .row.link').click();
  await waitFor(async () => (await tabsInMain()).some((t) => t.url.includes('alpha') && t.active), 'tab to reopen');
  await panel.locator('.pinned .row.link.active').waitFor();
});

test('browsing inside a pinned tab keeps its saved page, with a way back and a way to update it', async () => {
  const home = url('alpha.example.com', 'Alpha page');
  const savedUrl = async () => Object.values((await state(env.sw)).local.nodes).find((n) => n.kind === 'link').url;
  const alphaTab = async () => (await tabsInMain()).find((t) => (t.pendingUrl || t.url).includes('alpha.example.com'));
  const go = async (to) => {
    await env.sw.evaluate(([id, u]) => chrome.tabs.update(id, { url: u }), [(await alphaTab()).id, to]);
  };

  await go(url('alpha.example.com', 'Alpha article'));
  const row = panel.locator('.pinned .row.link');
  await row.locator('.sub.away', { hasText: 'Alpha article' }).waitFor();
  assert.match(await row.locator('.label').textContent(), /Alpha page/, 'row keeps the saved title');
  assert.equal(await savedUrl(), home, 'saved link unchanged');

  // Back to saved page from the favicon.
  await row.locator('button[aria-label="Back to saved page"]').click();
  await waitFor(async () => (await alphaTab()).url === home, 'tab to go back to the saved page');
  await waitFor(async () => (await row.locator('.sub.away').count()) === 0, 'away marker to clear');

  // Set to current page, on purpose, from the context menu.
  const article = url('alpha.example.com', 'Alpha article');
  await go(article);
  await row.locator('.sub.away').waitFor();
  await row.click({ button: 'right' });
  await panel.getByRole('menuitem', { name: 'Set to current page' }).click();
  await waitFor(async () => (await savedUrl()) === article, 'saved link to update');
  await waitFor(async () => (await row.locator('.sub.away').count()) === 0, 'row to be home again');

  // Put things back for the tests that follow.
  await go(home);
  await row.locator('.sub.away').waitFor();
  await row.click({ button: 'right' });
  await panel.getByRole('menuitem', { name: 'Set to current page' }).click();
  await waitFor(async () => (await savedUrl()) === home, 'saved link restored');
  await row.locator('.label', { hasText: 'Alpha page' }).waitFor();
});

test('renaming a pinned item with F2 sticks', async () => {
  const row = panel.locator('.pinned .row.link');
  await row.focus();
  await panel.keyboard.press('F2');
  await panel.locator('input.rename').fill('Alpha (renamed)');
  await panel.keyboard.press('Enter');
  await panel.locator('.pinned .row.link', { hasText: 'Alpha (renamed)' }).waitFor();
});

test('adding to favorites from the context menu', async () => {
  await panel.locator('.row.tab', { hasText: 'Beta page' }).click({ button: 'right' });
  await panel.getByRole('menuitem', { name: 'Add to favorites' }).click();
  await panel.locator('.favorites .fav').first().waitFor();
  assert.equal(await panel.locator('.favorites .fav').count(), 1);
});

test('folders: create, drop an item inside, collapse', async () => {
  await panel.locator('button[aria-label="New"]').click();
  await panel.getByRole('menuitem', { name: 'New folder' }).click();
  await panel.locator('input.rename').fill('Research');
  await panel.keyboard.press('Enter');
  const folder = panel.locator('.row.folder', { hasText: 'Research' });
  await folder.waitFor();
  await panel.locator('.pinned .row.link', { hasText: 'Alpha (renamed)' }).dragTo(folder);
  await panel.locator('.tree-children .row.link', { hasText: 'Alpha (renamed)' }).waitFor();
  await folder.click();
  await waitFor(async () => (await panel.locator('.tree-children').count()) === 0, 'folder to collapse');
  await folder.click();
});

test('folder contents are indented under their folder, level by level', async () => {
  const research = panel.locator('.row.folder', { hasText: 'Research' });
  await research.click({ button: 'right' });
  await panel.getByRole('menuitem', { name: 'New folder inside' }).click();
  await panel.locator('input.rename').fill('Sub');
  await panel.keyboard.press('Enter');
  const sub = panel.locator('.row.folder', { hasText: 'Sub' });
  await sub.waitFor();
  const x = async (loc) => (await loc.locator('.row-icon').first().boundingBox()).x;
  const researchX = await x(research);
  const alphaX = await x(panel.locator('.tree-children .row.link', { hasText: 'Alpha (renamed)' }));
  const subX = await x(sub);
  const emptyX = (await panel.locator('.folder-empty').first().boundingBox()).x
    + parseFloat(await panel.locator('.folder-empty').first().evaluate((el) => getComputedStyle(el).paddingLeft));
  assert.ok(alphaX - researchX >= 16, `child indented (folder ${researchX}, child ${alphaX})`);
  assert.equal(subX, alphaX, 'siblings line up');
  assert.ok(emptyX - subX >= 16, `second level indented again (${subX} -> ${emptyX})`);
  const guide = await panel.locator('.tree-children').first().evaluate((el) => {
    const g = getComputedStyle(el, '::before');
    return { content: g.content, width: parseFloat(g.width), left: parseFloat(g.left) };
  });
  assert.notEqual(guide.content, 'none', 'guide line is drawn');
  assert.ok(guide.width > 0);
  // Tidy up so later tests see the same tree as before.
  await sub.click({ button: 'right' });
  await panel.getByRole('menuitem', { name: 'Delete folder' }).click();
  await waitFor(async () => (await panel.locator('.row.folder', { hasText: 'Sub' }).count()) === 0, 'sub folder to be deleted');
});

test('Tidy groups Today tabs by site and Undo restores them', async () => {
  await openTabs(env, [
    url('github.com', 'Issues · bend'), url('github.com', 'Pull requests · bend'),
    url('booking.com', 'Hotels in Kyoto'), url('tripadvisor.com', 'Ramen in Kyoto'),
  ]);
  await panel.getByText('Ramen in Kyoto').waitFor();
  await panel.getByRole('button', { name: 'Tidy' }).click();
  await panel.locator('.group-header', { hasText: 'GitHub' }).waitFor();
  await panel.locator('.group-header', { hasText: 'Kyoto' }).waitFor();
  await panel.locator('.toast', { hasText: 'Tidied' }).locator('.toast-undo').click();
  await waitFor(async () => (await panel.locator('.group-header').count()) === 0, 'groups to be undone');
});

test('a Tidy group can be saved as a pinned folder', async () => {
  await panel.getByRole('button', { name: 'Tidy' }).click();
  const header = panel.locator('.group-header', { hasText: 'GitHub' });
  await header.waitFor();
  await header.hover();
  await header.locator('button[aria-label="Save as pinned folder"]').click();
  await panel.locator('.pinned .row.folder', { hasText: 'GitHub' }).waitFor();
});

test('command bar finds and switches to a tab', async () => {
  await panel.locator('body').press('Control+k');
  await panel.locator('.cmd input').fill('ramen');
  await panel.locator('.cmd-item.selected', { hasText: 'Ramen in Kyoto' }).waitFor();
  await panel.keyboard.press('Enter');
  await waitFor(async () => (await tabsInMain()).find((t) => t.active)?.title === 'Ramen in Kyoto', 'ramen tab to activate');
  assert.equal(await panel.locator('.cmd').count(), 0);
});

test('spaces keep their own Today tabs', async () => {
  await panel.locator('button[aria-label="New"]').click();
  await panel.getByRole('menuitem', { name: 'New space' }).click();
  await panel.locator('.sheet-input').fill('Work');
  await panel.getByRole('button', { name: 'Done' }).click();
  await panel.locator('.space-name', { hasText: 'Work' }).waitFor();
  const leftovers = await panel.locator('.today-list .row.tab .label').allTextContents();
  assert.deepEqual(leftovers, [], 'new space starts empty');
  await openTabs(env, [url('work.example.com', 'Work doc')]);
  await panel.getByText('Work doc').waitFor();
  await panel.locator('.space-dot').first().click();
  await panel.locator('.today-list .row.tab', { hasText: 'Ramen in Kyoto' }).waitFor();
  assert.equal(await panel.locator('.today-list .row.tab', { hasText: 'Work doc' }).count(), 0);
});

test('two-finger swipe moves between Spaces, following the fingers; small or vertical swipes do not', async () => {
  // Starts in the first Space (Personal) with a second one (Work) to its right.
  const main = panel.locator('main.scroll');
  const box = await main.boundingBox();
  await panel.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const spaceName = () => panel.locator('.space-name').textContent();
  const swipe = async (dx, dy = 0, steps = 8) => { for (let i = 0; i < steps; i++) { await panel.mouse.wheel(dx / steps, dy / steps); await sleep(12); } };
  const first = await spaceName();

  // Vertical scrolling is left alone.
  await swipe(0, 300);
  await sleep(300);
  assert.equal(await spaceName(), first);
  assert.equal(await main.evaluate((el) => el.style.transform), '');

  // A short sideways swipe drags the content, then springs back.
  await swipe(40);
  assert.match(await main.evaluate((el) => el.style.transform), /translateX\(-/, 'content follows the fingers');
  await sleep(700);
  assert.equal(await spaceName(), first, 'short swipe does not switch');
  assert.equal(await main.evaluate((el) => el.style.transform), '', 'springs back');

  // Swiping left past the edge has nowhere to go and springs back too.
  await swipe(-200);
  await sleep(700);
  assert.equal(await spaceName(), first);

  // A full swipe goes to the next Space, and back.
  await swipe(200);
  await panel.locator('.space-name', { hasText: 'Work' }).waitFor();
  await sleep(500);
  await swipe(-200);
  await waitFor(async () => (await spaceName()) === first, 'swipe back to the first Space');
  await sleep(400);

  // Keyboard: Alt/Ctrl + arrows (and + 1-9) switch too.
  await main.click({ position: { x: 5, y: 5 } }).catch(() => {});
  await panel.keyboard.press(process.platform === 'darwin' ? 'Control+ArrowRight' : 'Alt+ArrowRight');
  await panel.locator('.space-name', { hasText: 'Work' }).waitFor();
  await panel.keyboard.press(process.platform === 'darwin' ? 'Control+1' : 'Alt+1');
  await waitFor(async () => (await spaceName()) === first, 'shortcut back to the first Space');
});

test('auto-archive closes idle Today tabs into the Archive', async () => {
  await env.sw.evaluate(async (winId) => {
    await globalThis.__bend.enqueue(() => globalThis.__bend.dispatch({ type: 'updateSettings', patch: { archiveAfterMinutes: 60 } }, winId));
    const real = Date.now;
    Date.now = () => real() + 3 * 3600 * 1000; // three hours later
    try { await globalThis.__bend.enqueue(() => globalThis.__bend.sweep()); } finally { Date.now = real; }
  }, env.winId);
  const { local } = await state(env.sw);
  const archived = local.archive.map((e) => e.title);
  assert.ok(archived.includes('Hotels in Kyoto'), `archived: ${archived.join(', ')}`);
  const open = (await tabsInMain()).map((t) => t.title);
  assert.ok(open.includes('Alpha page'), 'pinned tab is never archived');
  assert.ok(open.includes('Ramen in Kyoto'), 'the active tab is never archived');
  await panel.locator('button[aria-label="Archive"]').click();
  await panel.locator('.archive-row', { hasText: 'Hotels in Kyoto' }).click();
  await waitFor(async () => (await tabsInMain()).some((t) => t.title === 'Hotels in Kyoto'), 'restored tab');
  await panel.keyboard.press('Escape');
});

test('Clear Today archives everything and Undo brings it back', async () => {
  await panel.locator('.scroll').waitFor();
  const before = (await tabsInMain()).length;
  await panel.getByRole('button', { name: 'Clear' }).click();
  await waitFor(async () => (await tabsInMain()).length < before, 'tabs to clear');
  await panel.locator('.toast-undo').last().click();
  await waitFor(async () => (await tabsInMain()).length >= before, 'tabs to come back');
});

test('Undo is refused after a later change, so it never discards newer saved items', async () => {
  const res = await env.sw.evaluate(async (winId) => {
    const b = globalThis.__bend;
    const tab = await chrome.tabs.create({ url: 'https://gamma.example.com/?t=Gamma', windowId: winId, active: false });
    await new Promise((r) => setTimeout(r, 300));
    const other = await chrome.tabs.create({ url: 'https://delta.example.com/?t=Delta', windowId: winId, active: false });
    await new Promise((r) => setTimeout(r, 300));
    const archived = await b.enqueue(() => b.dispatch({ type: 'archiveTab', tabId: tab.id }, winId));
    const cleared = await b.enqueue(() => b.dispatch({ type: 'deleteArchived', id: b.state.local.archive[0].id }, winId));
    const pinned = await b.enqueue(() => b.dispatch({ type: 'pinTab', tabId: other.id }, winId));
    // deleteNode is undoable; pin something after it, then try to undo the delete.
    const del = await b.enqueue(() => b.dispatch({ type: 'deleteNode', nodeId: pinned.result }, winId));
    const later = await chrome.tabs.create({ url: 'https://eps.example.com/?t=Eps', windowId: winId, active: false });
    await new Promise((r) => setTimeout(r, 300));
    const pinned2 = await b.enqueue(() => b.dispatch({ type: 'pinTab', tabId: later.id }, winId));
    const undo = await b.enqueue(() => b.runUndo(del.undoId));
    return { archived: !!archived, cleared: !!cleared, undoOk: undo?.ok, stillPinned: !!b.state.local.nodes[pinned2.result] };
  }, env.winId);
  assert.equal(res.stillPinned, true);
  assert.equal(res.undoOk, false);
});

test('split view: open a Today tab beside the current tab, then exit', async () => {
  const supported = await env.sw.evaluate(() => typeof chrome.tabs.createSplit === 'function');
  if (!supported) return; // Chrome < 155
  const [left, right] = await openTabs(env, [url('left.example.com', 'Left pane'), url('right.example.com', 'Right pane')]);
  await env.sw.evaluate((id) => chrome.tabs.update(id, { active: true }), left);
  await panel.locator('.row.tab.active', { hasText: 'Left pane' }).waitFor();
  await panel.locator('.row.tab', { hasText: 'Right pane' }).click({ button: 'right' });
  await panel.getByRole('menuitem', { name: /Open in split view/ }).click();
  const paired = await waitFor(async () => {
    const [a, b] = await env.sw.evaluate(async (ids) => Promise.all(ids.map((id) => chrome.tabs.get(id))), [left, right]);
    return a.splitViewId !== -1 && a.splitViewId === b.splitViewId;
  }, 'tabs to be split');
  assert.ok(paired);
  await panel.locator('.row.tab.split-partner', { hasText: 'Right pane' }).waitFor();
  await panel.locator('.row.tab', { hasText: 'Right pane' }).click({ button: 'right' });
  await panel.getByRole('menuitem', { name: 'Exit split view' }).click();
  await waitFor(async () => (await env.sw.evaluate((id) => chrome.tabs.get(id), left)).splitViewId === -1, 'split to close');
});

test('split view: the command bar opens a closed pinned item beside the current tab', async () => {
  const supported = await env.sw.evaluate(() => typeof chrome.tabs.createSplit === 'function');
  if (!supported) return;
  const pinnedRow = panel.locator('.pinned .row.link', { hasText: 'Alpha (renamed)' });
  await pinnedRow.hover();
  if (await pinnedRow.locator('button[aria-label="Close tab"]').count()) await pinnedRow.locator('button[aria-label="Close tab"]').click();
  await panel.locator('.pinned .row.link.unloaded', { hasText: 'Alpha (renamed)' }).waitFor();
  await panel.locator('body').press('Control+k');
  await panel.locator('.cmd input').fill('Split view with');
  await panel.keyboard.press('Enter');
  await panel.locator('.cmd-mode').waitFor();
  await panel.locator('.cmd input').fill('alpha');
  await panel.locator('.cmd-item.selected', { hasText: 'Alpha' }).waitFor();
  await panel.keyboard.press('Enter');
  const ok = await waitFor(async () => {
    const tabs = await env.sw.evaluate(() => chrome.tabs.query({}));
    const alpha = tabs.find((t) => (t.pendingUrl || t.url).includes('alpha.example.com'));
    const active = tabs.find((t) => t.active && t.windowId === alpha?.windowId);
    return alpha && active && alpha.splitViewId !== -1 && alpha.splitViewId === active.splitViewId;
  }, 'pinned item to open in split view');
  assert.ok(ok);
  await panel.locator('.pinned .row.link.open', { hasText: 'Alpha (renamed)' }).waitFor();
});

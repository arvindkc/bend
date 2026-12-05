// The panel's view of the world: Bend state from storage plus live tabs, kept fresh by events.
import { useEffect, useState } from '../vendor/preact-htm.js';
import { normalizeLocal, normalizeSession } from '../lib/state.js';

const listeners = new Set();
let snapshot = { ready: false, local: null, session: null, tabs: [], windowId: undefined };

function emit(patch) {
  snapshot = { ...snapshot, ...patch };
  for (const fn of listeners) fn(snapshot);
}

let tabTimer = null;
function refreshTabs() {
  clearTimeout(tabTimer);
  tabTimer = setTimeout(async () => {
    const tabs = await chrome.tabs.query({});
    emit({ tabs });
  }, 30);
}

export async function startStore() {
  const [win, { state }, { session }, tabs] = await Promise.all([
    chrome.windows.getCurrent(),
    chrome.storage.local.get('state'),
    chrome.storage.session.get('session'),
    chrome.tabs.query({}),
  ]);
  // ?windowId= lets the panel page be opened in a normal tab for debugging and end-to-end tests.
  const override = Number(new URLSearchParams(location.search).get('windowId'));
  emit({ ready: true, windowId: override || win.id, local: normalizeLocal(state), session: normalizeSession(session), tabs });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.state) emit({ local: normalizeLocal(changes.state.newValue) });
    if (area === 'session' && changes.session) emit({ session: normalizeSession(changes.session.newValue) });
  });
  for (const ev of ['onCreated', 'onUpdated', 'onRemoved', 'onActivated', 'onMoved', 'onAttached', 'onDetached', 'onReplaced']) {
    chrome.tabs[ev].addListener(refreshTabs);
  }
  // Wake the worker so a fresh install has state written before the first action.
  chrome.runtime.sendMessage({ type: 'ping' }).catch(() => {});
}

export function useStore() {
  const [state, setState] = useState(snapshot);
  useEffect(() => {
    listeners.add(setState);
    setState(snapshot);
    return () => listeners.delete(setState);
  }, []);
  return state;
}

export function getSnapshot() {
  return snapshot;
}

// ---------------------------------------------------------------------------------------------
// Talking to the worker

const toastListeners = new Set();
export function onToast(fn) {
  toastListeners.add(fn);
  return () => toastListeners.delete(fn);
}
export function showToast(t) {
  for (const fn of toastListeners) fn(t);
}

async function call(msg) {
  try {
    const res = await chrome.runtime.sendMessage({ windowId: snapshot.windowId, ...msg });
    if (res?.toast) showToast({ text: res.toast, undoId: res.undoId });
    if (res && res.ok === false && res.error) showToast({ text: `Something went wrong: ${res.error}` });
    return res;
  } catch (err) {
    showToast({ text: 'Bend is restarting, try again in a moment' });
    console.error(err);
    return null;
  }
}

export function send(action) {
  return call({ type: 'dispatch', action });
}

export function tidyToday(spaceId) {
  return call({ type: 'tidy', spaceId });
}

/** Chrome 155+ can show two tabs side by side and lets extensions create the split. */
export const SPLIT_SUPPORTED = typeof chrome.tabs?.createSplit === 'function';

/** Show a tab, saved item or URL in split view beside the current tab: { tabId } | { nodeId } | { url }. */
export function splitWith(target) {
  return call({ type: 'split', ...target });
}

export function exitSplit() {
  return call({ type: 'unsplit' });
}

export function closeDuplicates() {
  return call({ type: 'closeDuplicates' });
}

export function undo(undoId) {
  return call({ type: 'undo', undoId });
}

// Hide the sidebar. Chrome 141+ can close it by window; older versions close the panel page itself.
export function hidePanel() {
  const windowId = snapshot.windowId;
  if (chrome.sidePanel?.close && windowId !== undefined) {
    chrome.sidePanel.close({ windowId }).catch(() => window.close());
  } else {
    window.close();
  }
}

// The shortcut that shows/hides Bend, as the person set it at chrome://extensions/shortcuts.
let toggleShortcut = null;
export async function getToggleShortcut() {
  if (toggleShortcut !== null) return toggleShortcut;
  try {
    const cmds = await chrome.commands.getAll();
    toggleShortcut = cmds.find((c) => c.name === '_execute_action')?.shortcut || '';
  } catch { toggleShortcut = ''; }
  return toggleShortcut;
}

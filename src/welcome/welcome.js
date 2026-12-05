// sidePanel.open must be called synchronously inside the click, so look the window up first.
let windowId;
chrome.windows.getCurrent().then((w) => { windowId = w.id; });
document.getElementById('open').addEventListener('click', () => {
  if (windowId !== undefined) chrome.sidePanel.open({ windowId }).catch(() => {});
});
document.getElementById('settings').addEventListener('click', () => {
  chrome.tabs.create({ url: 'chrome://settings/appearance' });
});

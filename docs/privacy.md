# Bend privacy policy

_Last updated: December 2026_

Bend does not collect, transmit, sell or share any data. It has no servers, no accounts, no
analytics and no remote code.

## What Bend stores, and where

Everything is stored with `chrome.storage` inside your browser profile:

- **Spaces, favorites, pinned items and folders**: titles and URLs you save.
- **Archive**: the title and URL of tabs Bend closed, kept for the period you choose (30 days by
  default) and deletable at any time.
- **Settings.**
- **Session data** (`chrome.storage.session`, cleared when the browser closes): which tab belongs
  to which Space, Today order and Tidy groups.

You can export all of it as a JSON file, import it, or remove it by uninstalling the extension.

## On-device features

- **Tidy** groups tabs with a local algorithm.
- **Name groups with on-device AI** (off by default) uses Chrome's built-in model, which runs
  on your device. Bend sends nothing over the network for it.
- **Favicons** come from Chrome's own favicon cache (`favicon` permission), not from third-party
  services.

## Permissions and why Bend needs them

| Permission | Why |
| --- | --- |
| `sidePanel` | Shows Bend in Chrome's side panel. |
| `tabs` | Lists, opens, switches, moves and closes tabs, and reads their titles and URLs to show them. |
| `tabGroups` | Optional mirroring of Tidy groups into Chrome's native tab groups. |
| `storage` | Saves your Spaces, pinned items, archive and settings locally. |
| `alarms` | Checks once a minute for idle Today tabs to archive. |
| `favicon` | Shows site icons from Chrome's local cache. |
| `contextMenus` | Adds "Pin this page / link in Bend" to the right-click menu. |
| `search` | Runs command-bar searches with your default search engine. |
| `history` (optional) | Only if you turn on "Include browsing history" in Settings, so the command bar can search it. You can turn it off again, which gives the permission back. |

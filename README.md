# Bend

**A calm vertical sidebar for Chrome.** Favorites, pinned folders and Spaces you keep. Today
tabs that tidy and archive themselves. Bend brings the ideas people loved in Arc's sidebar to
regular Chrome as a side panel extension. It is original work and has no affiliation with
The Browser Company.

<p>
  <img src="docs/screenshots/sidebar-light.png" width="250" alt="Bend sidebar in light mode" />
  <img src="docs/screenshots/sidebar-dark.png" width="250" alt="Bend sidebar in dark mode" />
  <img src="docs/screenshots/tidy-light.png" width="250" alt="Today tabs tidied into groups" />
</p>

## What it does

| | |
| --- | --- |
| **Favorites** | Icon tiles at the top, shared by every Space. Click to jump to the open tab instead of opening a duplicate. A dot shows which are open. |
| **Pinned & folders** | Saved per Space. Rename anything (double-click or F2), nest folders, drag to reorder. Closing a pinned tab only unloads it. Browsing inside a pinned tab or favorite never changes what's saved: the row keeps its name and shows where you are now ("Team docs / Q3 planning notes"). Click the favicon badge (or an active favorite again) to go back to the saved page, and closing and reopening always loads the saved page. Right-click → *Set to current page* to save the new page in its place. |
| **Today** | Every other tab. New tabs land at the top. Idle tabs archive themselves after **24 hours** by default. Choose 1 hour to 30 days, any custom period, or never. The current tab, tabs playing sound and anything saved are never archived. |
| **Tidy** | One click groups Today tabs by site, then by shared topic ("Hotels in Kyoto" + "Ramen in Kyoto" → *Kyoto*). It runs on your device. Rename groups, ungroup them, save a group as a pinned folder, or undo. You can also mirror groups into Chrome's tab groups and let Chrome's on-device AI name them. |
| **Clear** | Archive every Today tab in the Space, with Undo. |
| **Spaces** | Separate contexts, each with its own icon, colour, pinned items and Today list. Switch with the dots at the bottom, a sideways two-finger swipe (the Space follows your fingers and springs into place; short or vertical swipes are left alone), or Ctrl/Alt + 1–9 and Ctrl/Alt + ←/→. Switching brings back the tab you last used in that Space. |
| **Archive** | Everything Bend closed, searchable and grouped by day. Click to restore. Kept for 30 days by default. |
| **Command bar** | <kbd>Ctrl/⌘ K</kbd> in Bend or <kbd>Alt Shift K</kbd> anywhere. Finds open tabs, pinned items, archived pages and (if you allow it) history. It runs actions and opens URLs or searches with your default search engine. |
| **Split view** | On Chrome 155+, show any tab, pinned item, favorite or archived page beside the current tab using Chrome's own split view. Right-click → *Open in split view*, or in the command bar choose *Split view with…* or press <kbd>⇧ Enter</kbd> on any result. *Exit split view* undoes it. The tab beside the current one is never auto-archived. |
| **Drag and drop** | Today → pinned to pin, pinned → Today to unpin, anything → favorites, into or out of folders and groups, onto a Space dot to move it, and links from a web page into the sidebar. |
| **Undo** | Deleting, clearing, closing groups, tidying, deleting a Space and importing all show an Undo toast (<kbd>Ctrl/⌘ Z</kbd>). |

## Install (developer mode)

1. Clone this repository.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose the
   repository folder (the one containing `manifest.json`).
3. Pin Bend in the toolbar (the puzzle-piece icon) and click it, or press <kbd>Alt Shift B</kbd>.

Requires Chrome 116 or later (any Chromium browser with the Side Panel API). Some extras use
newer Chrome. Reading which side the panel is on needs 140+, and `tab.lastAccessed` needs 121+.
Without them Bend falls back to its own tracking.

### Put it on the left

Extensions cannot choose the side panel's side. Chrome decides, and it's a single browser
setting: **Chrome Settings → Appearance → Side panel → Show on left**
(`chrome://settings/appearance`). The first time Bend opens on the right, it shows a short tip
with a button that opens that settings page. It confirms once the panel moves and doesn't come
back after you dismiss it. On Chrome versions older than 140, which can't report the side, the tip
shows once. The welcome page and Settings explain it too.

<img src="docs/screenshots/left-tip-light.png" width="250" alt="First-run tip for moving Bend to the left" />

## Keyboard

| Action | Keys |
| --- | --- |
| Show / hide Bend | <kbd>Alt Shift B</kbd>, the Bend toolbar icon, or the sidebar button at the top of Bend |
| Command bar (anywhere) | <kbd>Alt Shift K</kbd> |
| Pin / unpin current tab | <kbd>Alt Shift D</kbd> |
| Tidy Today | <kbd>Alt Shift T</kbd> |
| Command bar (in Bend) | <kbd>Ctrl/⌘ K</kbd> or <kbd>/</kbd> |
| Switch Space | <kbd>Ctrl 1–9</kbd> on macOS, <kbd>Alt 1–9</kbd> elsewhere; add <kbd>←</kbd>/<kbd>→</kbd> for previous/next |
| Move through the list / open | <kbd>↑</kbd> <kbd>↓</kbd> / <kbd>Enter</kbd> |
| Rename / delete or close | <kbd>F2</kbd> / <kbd>Delete</kbd> |
| Undo | <kbd>Ctrl/⌘ Z</kbd> while the toast is showing |

You can change the global shortcuts at `chrome://extensions/shortcuts`. Hiding Bend from the
toolbar icon or the shortcut needs Chrome 142 or later; on older versions they only open it, and the
button at the top of Bend hides it.

## What Chrome doesn't allow

- **Hiding the top tab strip.** Extensions can't do it, so Bend sits next to it as a better navigator.
- **Peek, Little Arc, Boosts.** These are browser-engine features, not sidebar features. Split view uses Chrome's own split view, which extensions can control from Chrome 155.
- **Chrome-pinned tabs** (pinned in the top strip) are left alone and don't show in Today.

## Privacy

Bend has no servers, accounts, analytics or remote code. Everything lives in
`chrome.storage` in your browser. Favicons come from Chrome's own cache. History search is off
until you turn it on, which asks Chrome for the optional `history` permission. See
[docs/privacy.md](docs/privacy.md).

## Development

```sh
npm test            # 40+ unit tests for the data model, Tidy, archive and search (Node 20+)
npm run test:e2e    # end-to-end tests in real Chromium with the extension loaded (needs Playwright)
npm run lint        # syntax check every file
npm run package     # dist/bend-<version>.zip for the Chrome Web Store
node scripts/screenshots.mjs   # regenerate docs/screenshots
npm run store-assets           # regenerate the Chrome Web Store images in store/images
```

There is no build step. The extension is plain ES modules, and the UI uses a vendored copy of
Preact + htm (`src/vendor`).

```
manifest.json
src/background.js        service worker: the only writer of state; runs tab effects, archive sweeps, Tidy
src/lib/state.js         data model + pure reducer (every rule lives here and is unit-tested)
src/lib/view.js          state + live tabs -> what the sidebar renders
src/lib/tidy.js          on-device grouping
src/lib/archive.js       which tabs are due to archive
src/lib/search.js        command-bar ranking
src/sidepanel/           the UI (Preact + htm)
src/welcome/             first-run page
tests/unit, tests/e2e    node:test suites
docs/research.md         what Arc's sidebar did, what people loved, and how Bend maps it to Chrome
```

**How state works:** `chrome.storage.local` holds Spaces, favorites, pinned items, the
archive and settings. `chrome.storage.session` holds the live part: which saved item is bound to
which tab, which Space each Today tab is in, Today order and Tidy groups. Side panels send
actions to the service worker. It applies them with the pure reducer in `src/lib/state.js` through
a single queue, saves, and runs the tab effects. Every open panel re-renders from
`storage.onChanged`. After a browser restart, tab ids change, so saved items re-attach to restored
tabs by URL.

## Publishing

Step-by-step instructions for the Chrome Web Store are in [PUBLISHING.md](PUBLISHING.md). The
listing copy, permission justifications and privacy answers are in
[store/listing.md](store/listing.md), and the store images are in [store/images](store/images).

## License

Bend is open source under the [MIT License](LICENSE), © 2026 KC
([@arvindkc](https://github.com/arvindkc)). You can use, copy, modify and redistribute it, including
commercially, as long as the copyright notice comes along. Bend is inspired by ideas from Arc's sidebar but uses none of its name, branding,
artwork or code.

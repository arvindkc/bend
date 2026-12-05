# Research: what made Arc's sidebar loved

Bend is an original Chrome extension inspired by the *ideas* in Arc's left sidebar. This
note records what Arc's sidebar did, what people loved and disliked about it, and how each
idea maps onto what a Chrome extension can actually do. No Arc branding, art or code is used.

## What Arc's sidebar did

Arc (The Browser Company, 2022 onward, now in maintenance mode) replaced the horizontal tab
strip with a vertical sidebar on the left. From top to bottom:

| Area | Behaviour |
| --- | --- |
| **Favorites** | Icon tiles at the very top, shared across every Space (up to ~12). Act like an app dock: click to open or jump to the already-open tab. Never archived. |
| **Space header** | The current Space's name and icon. Each Space has its own pinned tabs, folders and colour theme (e.g. Work, Personal, Research). |
| **Pinned tabs and folders** | Saved per Space. Can be renamed, nested in folders (folders can nest and collapse). Closing a pinned tab only *unloads* it; the entry stays. If you navigate away you can "reset" back to the pinned URL. Never auto-archived. |
| **Divider** | A line with a **Clear** button (closes all Today tabs) and, in Arc Max, a **Tidy** broom. Dragging a tab above the line pins it, below unpins it. |
| **Today / unpinned tabs** | Ephemeral tabs. New ones appear at the top. After a period of inactivity (default **12 hours**, configurable from 12 hours to 30 days) they are quietly **archived** (closed but recoverable). |
| **Tidy Tabs** | Groups Today tabs into named, collapsible groups (Arc used an LLM; only when there were more than ~6 tabs). Groups can be ungrouped or turned into a folder. |
| **Archive** | Searchable list of everything auto-archived or closed, restorable. |
| **Bottom bar** | Space switcher (icons), "+" menu for new tab / folder / space. Two-finger swipe or Ctrl+1..9 switches Spaces. |
| **Command Bar** (Cmd+T) | One box that searches open tabs, pinned items, history and the web, runs commands ("New space", "Reset", "Move to…") and switches Spaces. Jumps to an open tab instead of duplicating it. |

## What people loved

Collected from reviews, Reddit threads quoted in reviews, and long-term user write-ups
(sources below):

1. **The vertical sidebar itself.** "I miss Arc's sidebar the most. Everything else I can live
   without." Tabs as a readable list with full titles instead of shrinking favicons.
2. **Tab hygiene without effort.** Auto-archiving brought one reviewer from about 72 open tabs
   to about 14. You stop fearing tab bankruptcy because nothing is lost: it is in the archive.
3. **Clear mental split between "saved" and "today".** Pinned things are your workspace;
   everything else is scratch paper that cleans itself up.
4. **Spaces** to separate contexts (work, personal, a project) with instant switching and
   colour cues so you always know where you are.
5. **Folders** that nest and collapse, and renaming pinned tabs to what *you* call them
   (e.g. renaming a long site title to "Mastodon").
6. **Favorites as an app dock** that jumps to the open tab rather than opening duplicates.
7. **The Command Bar**: one keystroke to find any tab, page or action.
8. **Drag and drop everywhere**: drag to pin, to unpin, into a folder, into favorites.
9. **Tidy**: one click turns a messy list into labelled groups.

## What people disliked (and what Bend does about it)

| Complaint | Bend's answer |
| --- | --- |
| 12-hour auto-archive was too aggressive for some; others wanted it off. | Default **24 hours**, presets from 1 hour to 30 days, a custom value, or **Never**. Playing audio, the active tab and anything saved are never archived. |
| Tidy sent tab titles and URLs to a cloud AI; names could not be edited. | Tidy runs **entirely locally** (site + keyword clustering). If Chrome's built-in on-device model is available it can optionally improve group names; nothing leaves the device. Group names are editable, groups can be ungrouped or saved as a folder, and every Tidy can be undone. |
| Learning curve; Cmd+T no longer opened a plain new tab. | Chrome's own shortcuts are untouched. The command bar has its own shortcut. |
| Arc in maintenance mode; lock-in to one browser. | Bend runs in standard Chrome (and Chromium browsers with the Side Panel API), stores data locally, and can export/import a JSON backup. |
| Accidental loss when archiving. | Everything archived is listed, searchable and restorable; destructive actions show an Undo toast. |

## Mapping to Chrome's extension platform

| Arc idea | Chrome mechanism |
| --- | --- |
| Left sidebar | `chrome.sidePanel` (MV3). **Left vs right is a browser setting**, not something an extension can set: Chrome Settings > Appearance > Side panel > "Show on left" (or right-click the side panel header). Bend reads the current side with `sidePanel.getLayout()` (Chrome 140+) and shows a one-time hint if it is on the right. |
| Favorites / pinned / folders / spaces | Bend's own data model in `chrome.storage.local`, bound to live tabs at runtime. |
| Today tabs | Real Chrome tabs not bound to a saved item, tracked per Space via `chrome.storage.session`. |
| Auto-archive | `chrome.alarms` sweep every minute using `tab.lastAccessed` (Chrome 121+) with a tracked fallback. |
| Tidy | Local clustering; optional mirroring to native **Chrome tab groups** (`chrome.tabGroups`). |
| Command bar | In-panel palette over tabs, saved items, archive, opt-in history, actions, and `chrome.search` for the user's default search engine. |
| Favicons | `chrome-extension://<id>/_favicon/` via the `favicon` permission (no network calls to third parties). |
| Hiding tabs from the top strip | **Not possible** for extensions. The top tab strip stays; Bend is a better navigator next to it. Chrome's own vertical tabs, where available, can be turned off independently. |
| Peek, Split View, Little Arc, Boosts | Out of scope: these are browser-engine features, not sidebar features. |

## Sources

- [Switching from Arc: what users miss (SupaSidebar blog)](https://supasidebar.com/blog/switching-from-arc-browser)
- [Arc Browser review: 18 months with a browser that thinks differently (DEV)](https://dev.to/pickuma/arc-browser-review-18-months-with-a-browser-that-thinks-differently-26o1)
- [Arc browser review (Zapier)](https://zapier.com/blog/arc-browser-review/)
- [How pinned tabs work in Arc (All Things How)](https://allthings.how/how-do-pinned-tabs-work-in-arc-browser/)
- [How favorites work in Arc (All Things How)](https://allthings.how/how-do-favorites-work-in-arc-browser/)
- [Organize Today tabs with Tidy Tabs (All Things How)](https://allthings.how/how-to-organize-today-tabs-in-arc-browser-with-tidy-tabs/)
- [What's good about the Arc browser (Chris Coyier)](https://chriscoyier.net/2022/12/08/whats-good-about-the-arc-browser/)
- [Arc will change the way you work on the web (TidBITS)](https://tidbits.com/2023/05/01/arc-will-change-the-way-you-work-on-the-web/)
- [chrome.sidePanel API reference](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)

# Chrome Web Store listing for Bend

Everything to paste into the developer dashboard, field by field. The images are in
[`images/`](images/) and are rebuilt with `node scripts/store-assets.mjs`.

## Store listing tab

**Name** (from the manifest, can't be edited in the dashboard)

> Bend: Vertical Sidebar with Spaces

**Summary** (from the manifest `description`, max 132 characters)

> A calm vertical sidebar for Chrome: favorites, pinned folders, Spaces, Today tabs that tidy and archive themselves.

**Description** (paste as is; plain text, line breaks are kept)

```text
Bend puts your tabs in a calm vertical sidebar, right inside Chrome's side panel.

Keep what matters. Let the rest go.
Favorites, pinned pages and folders stay put. Every other tab lands in Today, and tabs you haven't touched in a while quietly archive themselves (after 24 hours by default, or whenever you choose). Nothing is lost: the Archive keeps them for 30 days, one click away.

WHAT YOU GET
• Favorites: icon tiles at the top that jump to the open tab instead of opening a duplicate.
• Pinned pages and folders: saved per Space. Rename, nest and drag to reorder. If you browse away, one click takes you back to the saved page.
• Today: every other tab, newest first. Idle tabs archive on a timer you control (1 hour to 30 days, or never). The current tab and tabs playing sound are never archived.
• Tidy: one click groups Today tabs by site and shared topic, e.g. "Hotels in Kyoto" and "Ramen in Kyoto" become Kyoto. Undo anytime, or save a group as a folder.
• Spaces: separate contexts for work, personal and side projects, each with its own icon, colour, pinned items and Today list. Switch with Ctrl/Alt + 1–9.
• Command bar: Ctrl/⌘ K in Bend, or Alt Shift K anywhere. Find open tabs, pinned pages and archived tabs, open URLs, search the web, and run actions.
• Split view: on Chrome 155 and later, open any tab or saved page beside the current one.
• Drag and drop everything, including links from web pages into the sidebar.
• Undo for every destructive action.
• Light and dark themes, full keyboard support.

PRIVATE BY DESIGN
Bend has no servers, no accounts, no analytics and no remote code. Your Spaces, pinned pages, archive and settings are stored by Chrome on your device and never leave it. Tidy runs locally. Optional on-device AI naming uses the model built into Chrome. History search is off until you turn it on. Export everything as JSON, or uninstall to remove it all.

TIPS
• Want the sidebar on the left? Chrome decides the side: Settings → Appearance → Side panel → Show on left. Bend shows you the way the first time.
• Shortcuts: Alt Shift B shows and hides Bend, Alt Shift D pins the current tab, Alt Shift T tidies Today. Change them at chrome://extensions/shortcuts.

Requires Chrome 116 or later.
```

**Category:** Productivity → Tools (or "Workflow & Planning" if offered)

**Language:** English (United States)

**Graphic assets**

| Field | File |
| --- | --- |
| Store icon (128×128) | `src/icons/icon128.png` |
| Screenshots (1280×800, up to 5, in this order) | `images/screenshot-1.png` … `images/screenshot-5.png` |
| Small promo tile (440×280) | `images/promo-small.png` |
| Marquee promo tile (1400×560, optional) | `images/promo-marquee.png` |
| Promo video | leave empty |

**Additional fields**

- Official URL: leave empty (it needs a site verified in Google Search Console).
- Homepage URL: `https://github.com/arvindkc/bend` (once the repository is public)
- Support URL: `https://github.com/arvindkc/bend/issues` (once the repository is public)
- Mature content: No

## Privacy practices tab

**Single purpose** (paste)

```text
Bend replaces Chrome's horizontal tab strip workflow with a vertical sidebar in the side panel, where users organize their open tabs into favorites, pinned folders, Spaces and a self-archiving "Today" list.
```

**Permission justifications** (one box per permission; paste each)

| Permission | Justification |
| --- | --- |
| `sidePanel` | Bend's whole interface is a sidebar shown in Chrome's side panel. The permission is needed to register and open that panel. |
| `tabs` | Bend is a tab manager. It lists the user's open tabs with their titles and URLs in the sidebar, and switches to, opens, moves, groups and closes tabs when the user asks it to or when an idle tab reaches the user's chosen archive time. The data stays on the device. |
| `tabGroups` | When the user turns on "Mirror groups as Chrome tab groups", Bend creates and labels Chrome tab groups that match its Tidy groups. |
| `storage` | Saves the user's Spaces, favorites, pinned pages, archive and settings locally with chrome.storage. Nothing is sent off the device. |
| `alarms` | A once-a-minute alarm checks for Today tabs that have been idle longer than the user's archive setting, so they can be archived even when the sidebar is closed. |
| `favicon` | Shows each site's icon next to its tab, read from Chrome's local favicon cache instead of a third-party service. |
| `contextMenus` | Adds "Pin this page in Bend", "Add this page to Bend favorites" and "Pin link in Bend" to the right-click menu. |
| `search` | When the user types a search into Bend's command bar, Bend sends it to the user's default search engine with chrome.search.query, like the address bar would. |
| `history` (optional) | Requested only when the user turns on "Include browsing history" in Settings, so the command bar can show matching history results. Results are shown locally and not stored. Turning the setting off removes the permission. |

If the dashboard shows a **host permission** box, Bend requests none, so there is nothing to
justify.

**Remote code:** No, I am not using remote code.

**Data usage**, "What user data do you plan to collect from users now or in the future?"

Google asks extensions to disclose data they handle even when it stays on the device. Bend reads
and saves page titles and URLs, so tick only:

- [x] **Web history**

Leave every other category unticked (personally identifiable information, health, financial and
payment, authentication, personal communications, location, user activity, website content).

Then tick all three certifications:

- [x] I do not sell or transfer user data to third parties, outside of the approved use cases
- [x] I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- [x] I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** `https://arvindkc.github.io/bend/privacy/` (see PUBLISHING.md, step 3)

## Distribution tab

- Payments: Free
- Visibility: Public (or Unlisted for a soft launch: only people with the link can find it)
- Regions: All regions

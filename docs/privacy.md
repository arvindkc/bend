---
title: Bend privacy policy
permalink: /privacy/
---

# Bend privacy policy

_Effective: December 5, 2026_

Bend is a Chrome extension that shows your tabs in a vertical sidebar. This policy explains what
information Bend handles and what it does with it. The short version: **everything stays in your
browser.** Bend has no servers, no accounts, no analytics, no ads and no remote code. It never
sends your data to the developer or to anyone else.

## What Bend handles

To show and organise your tabs, Bend reads the **title and address (URL) of your open tabs** in
Chrome. It saves the following with Chrome's own storage (`chrome.storage`), inside your Chrome
profile on your device:

- **Spaces, favorites, pinned items and folders.** The titles and URLs of pages you choose to save,
  and the names, icons and colours you give them.
- **Archive.** The title, URL and time of tabs Bend closed for you, so you can reopen them. They are
  kept for the period you choose (30 days by default), and you can delete them at any time.
- **Settings**, such as when tabs archive and which theme to use.
- **Session data** (`chrome.storage.session`, cleared when Chrome closes): which tab belongs to which
  Space, the order of Today tabs, and Tidy groups.

**Browsing history (optional).** If you turn on _Include browsing history_ in Settings, Chrome
asks you for the `history` permission, and the command bar searches your Chrome history as you type.
Bend reads it only to show results, and doesn't save or copy it. Turning the setting off hands the
permission back.

Bend does not handle names, email addresses, passwords, payment details, health data, location,
messages, keystrokes or the contents of web pages.

## What Bend does not do

- It does not send any of the above off your device. There is no Bend server to send it to.
- It does not sell, rent, share or transfer your data to anyone.
- It does not use your data for advertising, credit-worthiness or lending decisions, or anything
  unrelated to the sidebar.
- It does not use analytics, crash reporting or tracking of any kind.
- It does not load or run code from the internet. Everything it runs ships inside the extension.

## On-device features

- **Tidy** groups tabs with an algorithm that runs inside the extension.
- **Name groups with on-device AI** (off by default) uses the language model built into Chrome,
  which runs on your device. Bend sends nothing over the network for it.
- **Site icons** come from Chrome's own local favicon cache (the `favicon` permission), not from a
  third-party service.
- **Searches** you type in the command bar are handed to your default search engine through
  Chrome's `search` API, exactly as if you had typed them in the address bar. That search engine's
  own privacy policy applies to them.

## Chrome Sync

Bend stores its data with `chrome.storage.local`, which Chrome does not sync between devices.

## Your control over your data

- **See and export it:** Settings → _Export_ saves everything Bend stores as a JSON file.
- **Delete some of it:** remove pinned items, Spaces or archived tabs in the sidebar.
- **Delete all of it:** uninstall Bend. Chrome deletes all of the extension's storage.

## Permissions and why Bend needs them

| Permission | Why |
| --- | --- |
| `sidePanel` | Shows Bend in Chrome's side panel. |
| `tabs` | Lists, opens, switches, moves and closes tabs, and reads their titles and URLs to show them in the sidebar. |
| `tabGroups` | Mirrors Tidy groups into Chrome's tab groups, if you turn that on. |
| `storage` | Saves your Spaces, pinned items, archive and settings on your device. |
| `alarms` | Checks once a minute for idle Today tabs to archive. |
| `favicon` | Shows site icons from Chrome's local cache. |
| `contextMenus` | Adds "Pin this page", "Add to favorites" and "Pin link" items for Bend to the right-click menu. |
| `search` | Runs command-bar searches with your default search engine. |
| `history` (optional) | Only if you turn on "Include browsing history", so the command bar can search it. |

## Children

Bend is a general-purpose browser tool. It is not directed at children and collects no personal
information from anyone.

## Changes

If this policy changes, the new version will be posted at this address with a new effective date.
A change that would send any data off your device would be announced in the extension's store
listing and release notes before it takes effect, and would require your consent.

## Contact

Questions about this policy: open an issue at <https://github.com/arvindkc/bend/issues>.

Bend is an independent project. It has no affiliation with Google, or with The Browser Company.

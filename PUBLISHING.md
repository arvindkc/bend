# Publishing Bend to the Chrome Web Store

This is the full path from this repository to a public listing. Steps marked **(you)** need your
Google account, a payment card or a GitHub setting, so only you can do them. Everything you paste
into the dashboard is in [`store/listing.md`](store/listing.md).

Plan on about an hour of your time, then a review that usually takes from a few days to a couple
of weeks.

## 1. Check and build the package

```sh
npm install
npm test                 # unit tests
npm run test:e2e         # real Chromium with the extension loaded
npm run lint             # every file parses
npm run package          # -> dist/bend-<version>.zip
```

`npm run package` checks the manifest first (version, description length, icons, every file the
manifest and the pages point at, no remote scripts) and refuses to build if something is off. The
ZIP holds only `manifest.json`, `LICENSE` and `src/` (no tests, docs or scripts). It works on
macOS, Windows and Linux without a `zip` tool.

**Try the exact ZIP before you upload it:** unzip it into a new folder, open
`chrome://extensions`, turn on Developer mode, click **Load unpacked**, pick that folder, and click
around: open the sidebar, pin a tab, Tidy, the command bar, Settings. Remove the unpacked copy
afterwards so it doesn't run alongside the store version.

## 2. Register as a Chrome Web Store developer (you)

1. Pick the Google account that will own Bend. The developer email can't be changed later, so a
   dedicated address you check often is a good idea.
2. Turn on **2-Step Verification** for that account (<https://myaccount.google.com/security>).
   Google requires it to publish.
3. Open the developer dashboard: <https://chrome.google.com/webstore/devconsole>.
4. Accept the developer agreement and pay the **one-time registration fee** (US$5 at the time of
   writing; the dashboard shows the current amount).
5. In **Account**, fill in the publisher name shown on the listing (for example "KC" or "Bend"),
   verify your contact email, and answer the **trader / non-trader** question. A free hobby
   project with no business behind it is normally "non-trader"; a trader has to show an address
   and phone number to EU users.

## 3. Publish the privacy policy at a public URL (you)

The store needs a privacy policy link, and [`docs/privacy.md`](docs/privacy.md) is ready for
GitHub Pages. The repository is private right now, and GitHub Pages on a private repository needs
a paid GitHub plan, so pick one:

- **Recommended: make the repository public** (it's MIT-licensed open source, and the listing,
  privacy policy and support links all point at it). GitHub → Settings → General → Danger Zone →
  Change visibility → Public. Then Settings → Pages → Source: **Deploy from a branch**, Branch:
  **main**, Folder: **/docs** → Save. After a minute or two the policy is at
  **<https://arvindkc.github.io/bend/privacy/>**. Open it to check.
- **Keep the repo private:** paste the contents of `docs/privacy.md` into a public GitHub Gist,
  a Google Doc shared as "Anyone with the link", or your own site, and use that URL instead. Then
  also replace the GitHub issues contact in the policy with an email or form you are happy to
  publish, and leave the Homepage and Support URLs in the listing empty.

## 4. Upload the ZIP

1. In the dashboard, click **New item** and upload `dist/bend-<version>.zip`.
2. The item opens with tabs on the left. Fill them in from [`store/listing.md`](store/listing.md):

**Package:** nothing to do; it shows the uploaded version.

**Store listing**

- Description, category (Productivity) and language: paste from `store/listing.md`. The name and
  summary come from `manifest.json` automatically.
- Store icon: `src/icons/icon128.png`.
- Screenshots: `store/images/screenshot-1.png` to `screenshot-5.png` (1280×800).
- Small promo tile: `store/images/promo-small.png` (440×280). Marquee: `promo-marquee.png`
  (1400×560, optional; only used if Google features the extension).
- Homepage and support URLs: the GitHub links, if the repo is public.

**Privacy practices**

- Single purpose: paste.
- Permission justifications: one box per permission; paste each from the table. Bend asks for no
  host permissions.
- Remote code: **No, I am not using remote code.**
- Data usage: tick **Web history** only, then tick all three certifications. (Google asks for
  disclosure even when data never leaves the device. Bend saves page titles and URLs locally.)
- Privacy policy URL: the URL from step 3.

**Distribution**

- Payments: Free. Visibility: **Public**, or **Unlisted** if you'd like a quiet launch where only
  people with the link can install it. Regions: all.

**Test instructions:** none needed; Bend has no login.

3. Click **Save draft**, fix anything the dashboard flags in red, then **Submit for review**.
   Leave "Publish automatically after review" on if you want it live as soon as it passes.

## 5. Review

- You'll get an email when the review finishes. The **Status** tab shows where it is.
- Extensions that ask for `tabs` and `history` get a closer look, which is why the justifications
  above are specific. If it's rejected, the email names the policy and usually the fix; reply or
  resubmit from the dashboard.
- Common rejection reasons, already handled here: unused permissions (each one is used), missing
  or vague justifications, a privacy policy that doesn't match the data disclosure, keyword
  stuffing or other brands' names in the listing (the listing doesn't mention Arc), and screenshots
  that aren't 1280×800 or 640×400.

## 6. After it's live

- Your listing URL is `https://chromewebstore.google.com/detail/<item-id>`. Add it to the README.
- **Updates:** bump `version` in both `manifest.json` and `package.json` (for example `0.1.1`),
  run step 1 again, then in the dashboard open the item → **Package** → **Upload new package** →
  **Submit for review**. The store only accepts a version number higher than the live one, and
  Chrome updates installed copies on its own within a few hours.
- **New permissions** in an update disable the extension for existing users until they accept
  them, so add one only when it's needed, and fill in its justification before submitting.
- **Store images:** `node scripts/store-assets.mjs` rebuilds the screenshots and tiles from the
  real extension (needs Playwright). `node scripts/screenshots.mjs` rebuilds the README shots.

## What's already done in this repository

- Manifest V3, minimal permissions, `history` optional and asked for only when the user turns it on,
  no host permissions, no remote code (Preact + htm are vendored).
- Icons at 16, 32, 48 and 128 px, the 128 px one with the store's 16 px transparent padding.
- `npm run package` builds and checks a clean, reproducible upload ZIP.
- Privacy policy ready for GitHub Pages: `docs/privacy.md`.
- Store copy, permission justifications and privacy answers: `store/listing.md`.
- Five 1280×800 screenshots and both promo tiles: `store/images/`.

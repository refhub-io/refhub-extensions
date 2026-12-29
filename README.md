# refhub-extensions

> // browser_extension for [refhub.io](https://refhub.io)

[![Available in the Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-available-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/refhub/ggoophlbadcgkmcpnbnfjacknccpkmgc)
[![Get the Firefox Add-on](https://img.shields.io/badge/Firefox%20Add--ons-available-FF7139?logo=firefoxbrowser&logoColor=white)](https://addons.mozilla.org/en-US/firefox/addon/refhub/)

browser extension for saving papers to refhub directly from any tab. one shared source tree, browser-specific manifests for chrome and firefox.

current version: `3.0.0`. see [`CHANGELOG.md`](./CHANGELOG.md).

---

## // what it does

open it on a paper's page, in a publisher's reader, or on a pdf:

- reads title, authors, year, venue, volume, issue, pages, doi, abstract, keywords and type
- looks the doi up in refhub when authors, year or venue are missing
- tells you when the chosen vault already has the paper
- saves it to a vault you can write to, or to your inbox to file and tag later (`inbox (file later)`, first in the list)
- saves its pdf to your google drive, when drive is linked in refhub. your browser downloads it, with your own access

opens with `alt+shift+r`, saves with `enter` or `ctrl+s`. dark by default, with a light theme.

---

## // build

```sh
npm run build
```

release builds default to production endpoints, locked in the options ui. for local or self-hosted work:

```sh
REFHUB_ALLOW_CUSTOM_URLS=1 \
REFHUB_API_BASE_URL=https://refhub-api.netlify.app \
REFHUB_APP_BASE_URL=https://refhub.io \
npm run build

# or shortcut
npm run build:dev
```

output:

```
dist/chrome
dist/firefox
```

manifest strategy:
- chrome: mv3 `background.service_worker`
- firefox: mv3 `background.scripts` — loads as a temporary add-on without forking runtime code

---

## // install

### store (recommended)

- **chrome / chromium** — [chrome web store](https://chromewebstore.google.com/detail/refhub/ggoophlbadcgkmcpnbnfjacknccpkmgc)
- **firefox** — [mozilla add-ons](https://addons.mozilla.org/en-US/firefox/addon/refhub/)

### developer preview

**chrome / chromium**

1. run `npm run build` or download the latest release zip
2. extract to a folder on disk
3. open `chrome://extensions`
4. enable developer mode (top-right toggle)
5. click load unpacked → select `dist/chrome`, or the folder you extracted the zip to

**firefox**

1. run `npm run build` or download the latest release zip
2. extract to a folder on disk
3. open `about:debugging#/runtime/this-firefox`
4. click load temporary add-on → select `dist/firefox/manifest.json`, or `manifest.json` in the folder you extracted

> firefox temporary add-ons are removed on browser restart — preview/testing only.
> do **not** load the release zip directly via "extensions → load from file" — firefox rejects unsigned packages.

see [`docs/RELEASE_NOTES.md`](./docs/RELEASE_NOTES.md) for detailed user-facing install instructions.

---

## // setup

1. in refhub, open [account settings → api_keys](https://refhub.io/profile-edit?tab=api-keys)
2. create a key with `vaults:read` and `vaults:write`. you can limit it to some vaults
3. paste it in the extension's settings. it's checked before it's saved

the extension writes: every save adds a paper to a vault or to your inbox. so it needs `vaults:write`, and a read-only key (`vaults:read` alone) is refused when you check it, with nothing saved. a key limited to some vaults still works; with none you own or edit, papers go to your inbox. to check a key, the extension sends refhub an empty inbox capture: a read-only key is refused for its scope, a key that can write is refused because the capture is empty, so nothing is created.
4. optional: link google drive under `storage` in account settings, to save pdfs

for local or self-hosted work, a dev build also asks for the api address (no `/api/v1`) and the app address.

---

## // permissions

| permission | why |
|---|---|
| access to all websites | papers are on thousands of sites, and a pdf is often on a different one than its article. used to read the page, find the article behind a pdf, and download the pdf |
| `activeTab`, `scripting` | read the page you opened the popup on |
| `storage` | keep the api key, last vault (or inbox) and pdf choice on this computer |

nothing runs until you open the popup. since 3.0.0 there is no `cookies` permission, and no cookie is ever sent to refhub.

what is sent to refhub:

- when you check a key: an empty inbox capture, to learn whether the key can write (nothing is created)
- on opening the popup: the doi and title, to look up missing details and to check the vault for a copy
- on saving: the paper's details and the vault, or only the details for the inbox
- for a pdf: the drive file's id, name and link. the file goes straight from your browser to google drive

---

## // supported pages

any page with citation metadata, which covers most publishers, repositories and open journal systems. these get extra handling:

| site | what's special |
|---|---|
| arxiv, biorxiv, medrxiv | doi and first-version year; abstract, html and pdf pages |
| acm, wiley, taylor & francis, sage, science and others on atypon | the pdf reader, and acm's pages, which have no citation tags |
| ieee xplore | details and pdf from the article page or the pdf reader |
| sciencedirect | authors, and the article behind a signed pdf link |
| springer, nature, plos, frontiers, mdpi, pmc, hal | the article behind a pdf |
| openreview, acl, pmlr, neurips, cvf | the article behind a pdf |

other pdfs are identified by the doi inside them. pages without citation metadata are saved as `misc`.

not supported: search results and other pages with many papers, and pages that are still checking your browser.

---

## // architecture

```
src/js/
  background.js      reads the tab, saves, stores the pdf
  popup.js           the popup
  options.js         settings
  api.js             the refhub api routes it uses
  capture/
    page.js          runs in the tab: collects, doesn't interpret
    metadata.js      page → one refhub paper
    text.js          names, dates, dois, addresses
    pdf.js           finds the doi inside a pdf
  publishers/        one small module per site that needs it; simple.js for one-line rules
test/                node --test, no dependencies
assets/              logo and store images
```

to support a site: check that a page really needs help first (most don't), add a rule to `publishers/simple.js` or a module, and add its addresses to `test/publishers.test.js`.

```sh
npm test
npm run build
npm run package   # zips for both stores
```

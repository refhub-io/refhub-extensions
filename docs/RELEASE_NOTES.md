# releasing

1. bump `version` in `package.json`, run `npm install --package-lock-only`, and add the changelog entry.
2. `npm test && npm run package` writes `refhub-chrome-X.Y.Z.zip` and `refhub-firefox-X.Y.Z.zip`. they aren't committed.
3. tag `vX.Y.Z` and attach both zips to the GitHub release.
4. upload to the [chrome web store](https://chrome.google.com/webstore/devconsole) and [mozilla add-ons](https://addons.mozilla.org/developers/).

## 3.0.0 in the stores

- **permissions:** `cookies` is gone and nothing was added, so nobody is asked to approve anything.
- **firefox data collection:** the manifest now declares `websiteContent` (the paper's details) and `authenticationInfo` (the refhub api key). it said `none` before, which wasn't accurate.
- **chrome privacy tab:** make the same two declarations. justification for host access: papers and their pdfs are on thousands of publishers' sites; the extension reads a page only when the reader opens the popup on it.
- **single purpose:** save the paper you're reading, and its pdf, to a refhub vault.
- **images:** replace the old icon and screenshots with the ones in [`assets/`](../assets/README.md), which also has captions.

## store text

**short:** save the paper you're reading, and its pdf, to a refhub vault.

**long:**

open refhub on a paper's page or pdf and save it to one of your vaults, with its authors, year, venue, pages, doi and abstract filled in.

- works on arxiv, acm, ieee, wiley, springer, nature, sciencedirect, plos, acl, openreview and any site with citation metadata
- saves the pdf to your own google drive, with the access your browser already has
- tells you when a vault already has the paper
- reads a page only when you open the popup. no cookies, no tracking

you need a free refhub account and an api key from your account settings.

## install a build without a store

- **chrome:** `chrome://extensions` → developer mode → load unpacked → `dist/chrome`
- **firefox:** `about:debugging#/runtime/this-firefox` → load temporary add-on → `dist/firefox/manifest.json`. it's removed when firefox restarts.

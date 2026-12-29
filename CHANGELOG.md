# Changelog

All notable changes to `@refhub/browser-extension` are documented in this
file.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
this project uses [Semantic Versioning](https://semver.org/). History prior
to 2.0.0 was not tracked in this file.

## [Unreleased]

## [3.1.0] - 2026-12-29

### Added
- **Save to your inbox, file it later** (#20). `inbox (file later)` is first in the popup's list: the paper goes to your refhub inbox with what the page said about it (its DOI, title, authors and abstract), to be filed into a vault and tagged from there. The button reads `add to inbox`, the pdf option is off (an inbox paper has no vault to attach it to yet), and `open inbox` follows. The popup remembers the choice like a vault. A key that can't write to any vault can still save to the inbox. The list's label reads `// save to`.
- **Dependabot** (`.github/dependabot.yml`): npm updates once a month, minor and patch grouped into one PR, majors on their own. Security fixes open immediately once alerts are on in the repository settings.

### Changed
- **The extension asks for a key that can write.** It only saves, so settings says a key needs `vaults:write` and refuses a read-only one when you check it (it isn't kept). The check sends an empty inbox capture, which a read-only key is refused for its scope and a write key for being empty, so nothing is made. A save with a read-only key says the key is read-only instead of "isn't allowed to do that". The README explains why.

### Fixed
- **The warning for a key with no vault to add to says why:** it covers no vault you own or edit (the list goes by your role in each vault, not the key's scope), so papers go to the inbox. It used to suggest adding `vaults:write`, which doesn't help there; a key without `vaults:write` can't save to a vault or the inbox.
- **The popup's controls match the app:** the vault list has refhub's chevron, keeps its text clear of it and lists vaults in the theme's colours. The pdf checkbox is a rounded box that's visible in the light theme too, orchid with a clear tick when on, and lined up with its label. `// details` opens with a chevron instead of the browser's triangle.

## [3.0.0] - 2026-12-19

A rebuild of capture and of the interface, for refhub 3.0.

### Changed
- **Your browser downloads every PDF** and puts it straight in your Google Drive (#13, #14). Until now refhub's server usually fetched it, with your cookies for that site, and publishers that block servers (Wiley, ACM, bioRxiv) refused.
- **No cookies.** The extension no longer reads or sends any, and the `cookies` permission is gone.
- **PDFs are also saved from article pages,** not only from a PDF tab. A checkbox turns it off, and is remembered.
- New look in the refhub 3.0 identity, with dark and light themes.
- All text in the popup and settings is lowercase, messages included. Paper details and vault names keep their own capitals.
- Settings check the API key before saving it.

### Added
- Volume, issue, pages, publisher, ISSN, ISBN, keywords and the kind of paper (conference paper, chapter, thesis, report).
- A lookup by DOI when a page lacks authors, year or venue. It also saves papers whose page is behind a bot check, when the address has the DOI.
- A warning when the vault already has the paper.
- `Alt+Shift+R` opens the popup; `Ctrl+S` saves.
- Articles behind PDFs on Nature, OpenReview, ACL, PMLR, NeurIPS, CVF, PLOS, Frontiers, MDPI, PMC and Open Journal Systems, and on more Atypon sites.
- Tests, and CI.
- `assets/`: the logo in every size, and the store icons, screenshots and promo tiles.

### Fixed
- ACM papers are saved with their DOI, year and proceedings, and without "View Profile" as an author (#10).
- The year was missing on sites that only give `citation_date`, such as PLOS and Open Journal Systems, and wrong on arXiv, where the latest revision was used.
- arXiv papers are saved with their DOI.
- Authors were listed twice when a page names them in two ways (Springer chapters, Frontiers), and names could be in either order.
- Error pages and bot checks ("Just a moment...", "403") are no longer saved as papers.
- A sign-in page behind a PDF link is no longer uploaded as the PDF.
- If refhub can't attach an uploaded PDF, the popup says so instead of reporting success.
- Personal, short-lived PDF links are no longer stored in the vault.
- Saving the settings no longer forgets the last vault, and a new key no longer shows the old key's vaults.
- The store data declarations say what is sent.
- The Firefox add-on ID matches the listing on Mozilla Add-ons again, so the store accepts the update.

### Removed
- `docs/spec.md` and `docs/api-interaction-notes.md`, the plans for the first version.
- `build-info.json` is no longer readable by websites, which could use it to detect the extension.

## [2.0.1] - 2026-08-22

### Added
- Added a changelog so future browser-extension release notes have a
  canonical home.

## [2.0.0] - 2026-07-08

### Added
- Established the browser-extension release baseline with Google Drive PDF
  saving support and Chrome/Firefox release artifacts.

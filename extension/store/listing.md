# Chrome Web Store listing: PFD Tools

Everything to paste into the developer dashboard, by tab. The same text works for Edge Add-ons.

**Upload:** `dist/PFD-Tools-extension-<version>-store.zip` (run `python3 build_extension.py`).
It has `manifest.json` at the top level and leaves out the developer-mode notes.

## Store listing tab

**Name** (from the manifest): PFD Tools – Process Flow Diagrams

**Summary** (from the manifest, 129 of 132 characters):
Process flow diagrams in draw.io (app.diagrams.net): equipment symbols with tags, numbered streams and spreadsheet-linked tables.

**Description** (plain text; paste as is):

```
PFD Tools adds process flow diagram tools to draw.io (app.diagrams.net). It was built for a materials engineering capstone course, where student groups draw, number and document their process together.

What it adds
• PFD Symbols palette: 80+ materials-processing symbols (scrap preparation, melting, casting, heat treatment, polymers, powders and atomisation, additive manufacturing, sintering, primary metals, metal forming, surface engineering, ceramics and glass), plus draw.io's own process-engineering shapes.
• Equipment tags: every unit gets a tag such as F-203 (type, plant area, number), with letter suffixes for parallel units (F-203A, F-203B).
• Numbered streams whose labels show mass flow, temperature, pressure and enthalpy, and power, reaction heat and heat duty (W, R, Q) for each unit.
• Spreadsheet link: connect a stream table and an equipment energy table (.xlsx or .csv) and update every label in one step. Generate workbook turns a sketch into a ready-to-fill spreadsheet.
• Display units and rounding per page, split and merge points, off-page connectors for multi-page diagrams, and dark mode.
• Works with draw.io's real-time collaboration on Google Drive and OneDrive.

PFD Tools doesn't calculate mass or energy balances. That part is left to the students.

Privacy: everything runs in your browser. The extension sends no data anywhere. Spreadsheets you link are read on your own computer, and settings are saved in the diagram file.

PFD Tools is not made by or affiliated with draw.io or JGraph Ltd. draw.io is a trademark of JGraph Ltd.
```

**Category:** Education (Productivity › Tools also fits)

**Language:** English

**Graphic assets** (all in `extension/store/`):

| Field | File |
|---|---|
| Store icon (128×128) | `../icons/icon128.png` |
| Screenshots (1280×800, upload in this order) | `screenshot-1-flowsheet.png`, `screenshot-2-dark.png`, `screenshot-3-menu.png`, `screenshot-4-equipment.png`, `screenshot-5-workbook.png` |
| Small promo tile (440×280) | `promo-small-440x280.png` |
| Marquee promo tile (1400×560) | Optional; not made |

**Homepage URL:** https://github.com/Jarrod-Angove/pfd-tools-extension
**Support URL:** https://github.com/Jarrod-Angove/pfd-tools-extension/issues

## Privacy practices tab

**Single purpose:**

```
Adds tools for drawing process flow diagrams (equipment symbols with tags, numbered streams, and labels filled from a linked spreadsheet) to the draw.io editor at app.diagrams.net.
```

**Permission justification.** The manifest asks for no permissions. It has one content script on
`https://app.diagrams.net/*`, which the dashboard may list as a host permission:

```
The extension's only job is to add its menu, symbol palette and dialogs to the draw.io editor, so its script runs only on https://app.diagrams.net. It requests no other sites or permissions.
```

**Remote code:** No, I am not using remote code. All code is in the package.

**Data usage:** tick none of the data categories. The extension reads the open diagram and any
spreadsheet the user picks, but only in the browser; nothing is sent to the developer or anyone
else. Uploaded custom symbols are kept in the browser's local storage on that computer.

Then tick the three certifications:
- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL:** https://jarrod-angove.github.io/pfd-tools-extension/privacy-policy
(GitHub Pages, from `docs/privacy-policy.md`). With no data collected the form may not require
it, but it doesn't hurt to give it.

## Distribution tab

**Visibility:** Unlisted (anyone with the link can install; it doesn't show in search).
**Regions:** All regions.

## Notes for the reviewer (Test instructions, if shown)

```
No account or login is needed.
1. Open https://app.diagrams.net. If asked where to save, choose "Device" or "Decide later".
2. A "PFD Symbols" palette appears at the top of the shapes panel. The PFD Tools menu is at the bottom of the "..." menu (top right) in draw.io's current default layout, or between Extras and Help in the classic layout.
3. Drag a symbol from the palette: it gets an equipment tag (e.g. SH-101). Draw an arrow between two symbols and use PFD Tools > Make selected arrows into streams to number it.
4. PFD Tools > Generate workbook shows the spreadsheet export.
The extension sends no network requests.
```

## Before each update

1. Bump `PFD_VERSION` in `plugin/pfd-tools.js` (the store needs a higher version each time).
2. `python3 build_extension.py`, then upload the new `-store.zip` under Package › Upload new package.
3. Each update goes through review again (usually a few days).

## Firefox (addons.mozilla.org)

**Where:** https://addons.mozilla.org/developers/ › Submit a New Add-on. It needs a free Mozilla
account with two-step verification.

**Upload:** `dist/PFD-Tools-extension-<version>-firefox.zip` (from `python3 build_extension.py`).
Its manifest carries the add-on ID `pfd-tools@jarrod-angove.github.io`, Firefox 140 or later,
and `data_collection_permissions: none`, which Firefox shows at install as "no data collected".

**Distribution:** "On this site" (listed). Firefox has no link-only option like Chrome's
Unlisted. The alternative, "On your own", gives a signed `.xpi` to host yourself, and updates
then need extra setup.

**Source code:** answer No when asked whether source code is needed. The package is plain,
readable JavaScript with no minifier or bundler; `pfd-tools.js` is `plugin/pfd-tools.js` with a
short wrapper. If a reviewer asks, point to the GitHub repo.

**Listing fields:**

| Field | Value |
|---|---|
| Name | PFD Tools – Process Flow Diagrams |
| Summary (250 characters max) | Same as the Chrome summary above |
| Description | Same as the Chrome description, plus the Firefox note below |
| Categories | Other (addons.mozilla.org has no education category) |
| Homepage | https://github.com/Jarrod-Angove/pfd-tools-extension |
| Support site | https://github.com/Jarrod-Angove/pfd-tools-extension/issues |
| Privacy policy | Paste the text of `docs/privacy-policy.md` (Firefox asks for the text, or a link if offered) |
| License | MIT |
| Screenshots | The same five files as for Chrome |
| Icon | `extension/icons/icon128.png` (Firefox takes it from the package) |

Add this line to the end of the description for Firefox:

```
In Firefox, use Sync now after saving your spreadsheet (automatic re-reading needs Chrome or Edge).
```

**Notes to reviewer:** the same steps as for Chrome. In draw.io's newer layout, PFD Tools is at the
bottom of the "…" menu.

**Each update:** bump `PFD_VERSION`, rebuild, and upload the new `-firefox.zip` under the add-on's
"Upload New Version".

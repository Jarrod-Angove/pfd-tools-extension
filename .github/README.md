# PFD Tools – Process Flow Diagrams

A Chrome, Edge and Firefox extension that adds process flow diagram tools to draw.io
(app.diagrams.net). It was built for a materials engineering capstone course, where student
groups draw and document a process together.

![Example flowsheet](../extension/store/screenshot-1-flowsheet.png)

## What it adds

- **PFD Symbols palette:** 80+ materials-processing symbols (casting, heat treatment, powders,
  additive manufacturing, metal forming, surface engineering, ceramics and glass and more), plus
  draw.io's own process-engineering shapes.
- **Equipment tags** such as F-203 (type, plant area, number), with letter suffixes for parallel
  units. **Replace equipment** swaps a unit's symbol without touching the streams around it.
- **Numbered streams** with mass flow, temperature, pressure and enthalpy labels, and power,
  reaction heat and heat duty (W, R, Q) for each unit.
- **Spreadsheet link:** connect a stream table and an equipment energy table (.xlsx or .csv)
  and update every label in one step. Generate workbook turns a sketch into a ready-to-fill
  spreadsheet. Group members can each sync from their own copy: a sync applies only the rows that
  copy changed, and asks before replacing a groupmate's newer values.
- Display units and rounding, split and merge points, off-page connectors, dark mode, and
  draw.io's real-time collaboration on Google Drive or OneDrive.

It doesn't calculate mass or energy balances; that's left to the students.

## Installing

- **Chrome and Edge:** install from the [Chrome Web Store](https://chromewebstore.google.com/detail/odpbpgjbajgbjmnacdbcfppljbpeohpn). Edge asks once
  to allow extensions from other stores.
- **Firefox:** the Firefox Add-ons listing is in review; its link will go here.
- **Developer mode (Chrome/Edge):** build it (below), open `chrome://extensions`, turn on
  Developer mode, click **Load unpacked** and choose `build/extension`.
- **Temporary add-on (Firefox):** build it, open `about:debugging#/runtime/this-firefox`, click
  **Load Temporary Add-on** and choose `build/extension-firefox/manifest.json`. It lasts until
  Firefox restarts.

Then open https://app.diagrams.net. PFD Tools is in the menu bar (classic layout) or at the
bottom of the "…" menu (draw.io's newer layout), and the PFD Symbols palette is at the top of
the shapes panel.

In Firefox, use Sync now after saving the spreadsheet: only Chrome and Edge can re-read it on
their own.

## Building

```bash
python3 build_extension.py
```

This wraps `plugin/pfd-tools.js` (the draw.io plugin, unchanged) so it waits for draw.io's
plugin loader, and writes:

- `build/extension/`: the unpacked extension.
- `dist/PFD-Tools-extension-<version>.zip`: for loading unpacked.
- `dist/PFD-Tools-extension-<version>-store.zip`: for the Chrome Web Store and Edge Add-ons.
- `build/extension-firefox/` and `dist/PFD-Tools-extension-<version>-firefox.zip`: for Firefox
  (the same code, with Firefox's add-on ID and data declaration in the manifest).

The version comes from `PFD_VERSION` in `plugin/pfd-tools.js`. Icons are drawn in
`extension/*.svg`; `python3 extension/make_icons.py` renders them with Chrome.

**Why an extension:** hosted draw.io only loads its own built-in plugins, and its content
security policy blocks scripts from other sites. An extension's content script runs in the
page anyway (`"world": "MAIN"`).

## Privacy

The extension sends no data anywhere. See the [privacy policy](https://jarrod-angove.github.io/pfd-tools-extension/privacy-policy).

## Licence

[MIT](../LICENSE).

---

PFD Tools is not made by or affiliated with draw.io or JGraph Ltd. draw.io is a trademark of
JGraph Ltd.

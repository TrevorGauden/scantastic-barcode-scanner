# Architecture and context notes

## Overview

Scantastic is a static HTML page with styles and markup in the root [`index.html`](../index.html) and native JavaScript modules in `js/`. There is no framework, build system, or server-side database.

- `js/scanner.js` owns camera/file scanning, viewer controls, and image preview state.
- `js/scan-interpreter.js` parses raw and GS1 values, validates GTIN check digits, and performs guarded public-source lookup.
- `js/scan-list.js` renders scan events and their product details.
- `js/product-list.js` renders editable products and the counting, picking, and stocking lists.
- `js/app.js` owns persistence, import/export, clear actions, and coordination.
- `js/catalog-import.js` converts supported catalog and legacy planogram formats into blended products and shelf layouts.
- `js/planogram.js` renders the optional shelf view with imported models displayed in their shelf positions.
- `js/model-viewer.js` loads GLB models from IndexedDB for the Planogram and expanded product details.
- `js/asset-store.js` stores imported GLB files in IndexedDB.

The viewer is first in portrait and on narrow screens. In landscape it sits at the left when its current width leaves enough space for the list; otherwise the list stacks beneath it.

## Scanner flow

1. `Scanner.startNow` requests `getUserMedia` with an ideal environment-facing camera before enumerating devices.
2. The browser's `BarcodeDetector` is used when available.
3. Otherwise, `Scanner` lazily loads `html5-qrcode`. Image-file scans use its file scanner and keep the selected image visible until a camera is selected.
4. Camera focus is left to browser and device defaults.
5. Touch swipes hide the viewer, except when they start on scanner controls or the scan-area resize grip.
6. Camera reads of the same barcode remain suppressed until it has been out of view for about 1.3 seconds; a short global cooldown also avoids near-simultaneous reads. In Counting and Picking, the first accepted scan highlights a product and the next accepted scan acts like a tap.

## Data and persistence

The application stores independent JSON arrays under these local-storage keys:

- `scantastic.products.v1`: products keyed by lookup GTIN (`id`) with editable `brand`, `variety`, `size`, `displayName`, `shelf`, and `shelfPosition`, source records, product-specific locations, and pending `movePlans` keyed by picked backstock location. Each location stores a role and quantity; the single display location additionally stores its capacity.
- `scantastic.scans.v1`: scan events with unique `id`, interpreted `code`, raw value, parsed GS1 `fields`, optional `productId`, `source`, `scannedAt`, and an optional lookup message.
- `scantastic.settings.v1`: viewer visibility and dimensions, scan-region percentages, and preferred camera.
- `scantastic.product-order.v1`: product list sorting preference (`first-scan`, `alphabetical`, or `shelf-position`).
- `scantastic.count-location.v1`: last selected location in Counting.
- `scantastic.pick-order.v1`: Picking sort preference (`most-empty` or `alphabetical`).
- `scantastic.planogram.v1`: display/shelf rows and their product slots, separate from stock counts and locations.
- `scantastic.planogram-display.v1`: last selected planogram display.

ZIP export contains a `scantastic-export.json` manifest with `{ version, products, scans, planogram }` and each stored 3D model under `models/`; product model paths point to their files in the archive. Import blends products by ID: non-empty existing product values, counts, and locations remain authoritative, while imported source records and missing metadata are added. Imported products without locations use their planogram display as the display location and `BS` as backstock. Scan events merge by ID. Supported imports include Scantastic JSON, product-list JSON arrays or `{ products }`/`{ data }` objects, legacy `{ catalog, layouts }` planogram exports, and ZIP archives containing a product JSON file plus GLB assets. The built-in `cooler_1_3d_models.zip` is deployed beside the page and can be loaded from the data menu.

GLB assets are stored in IndexedDB by product ID so the binary files do not consume local-storage space. ZIP export reads these assets from IndexedDB and packages them with the manifest for backup or transfer.

Products own their location names because the same product can be stocked in places such as a display cooler, walk-in cart, shelf, floor, or damage area, while another product can have different locations. Each product has at most one capacity-limited display location; other locations are counted as backstock. These free-text product-specific locations are independent of planogram shelf rows. Counting displays all locations on each product row and adjusts only the selected location. Clearing counts leaves locations and display capacities intact. Picking keeps a separate unit quantity per backstock location and is allowed when counts are unknown. Stocking confirms each picked line independently; a return move uses the alphabetically first backstock location. Confirming adjusts known source and destination counts while leaving unknown counts unknown. This is not sale-level depletion or lot accounting.

## Lookup sources

- Open Food Facts is queried only after extracting and validating a GTIN-8/12/13/14.
- Open Library is queried for valid ISBN-13-shaped GTINs.
- GS1 application-identifier values are retained on scan events; valid AI 01/02 GTINs are preferred for lookup.

Each product source record stores a source name, status, retrieval time, source data, and an optional message. Not-found and error outcomes are retained and are not automatically queried again; eligible sources with no prior attempt can still be checked. Pending attempts are persisted before the request so a reload does not silently repeat one.

## Deployment

GitHub Actions publishes `index.html` and the `js/` directory to GitHub Pages when `main` changes. There is no compilation step.

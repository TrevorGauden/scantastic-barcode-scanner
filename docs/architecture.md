# Architecture and context notes

## Overview

Scantastic is a static HTML page with styles and markup in the root [`index.html`](../index.html) and native JavaScript modules in `js/`. There is no framework, build system, or server-side database.

- `js/scanner.js` owns camera/file scanning, viewer controls, and image preview state.
- `js/scan-interpreter.js` parses raw and GS1 values, validates GTIN check digits, and performs guarded public-source lookup.
- `js/scan-list.js` renders scan events and their product details.
- `js/product-list.js` renders editable products, source data, and scan counts.
- `js/app.js` owns persistence, import/export, clear actions, and coordination.

The viewer is first in portrait and on narrow screens. In landscape it sits at the left when its current width leaves enough space for the list; otherwise the list stacks beneath it.

## Scanner flow

1. `Scanner.startNow` requests `getUserMedia` with an ideal environment-facing camera before enumerating devices.
2. The browser's `BarcodeDetector` is used when available.
3. Otherwise, `Scanner` lazily loads `html5-qrcode`. Image-file scans use its file scanner and keep the selected image visible until a camera is selected.
4. Camera focus is left to browser and device defaults.
5. Touch swipes hide the viewer, except when they start on scanner controls or the scan-area resize grip.
6. Accepted scan events use a short global cooldown plus same-code suppression to avoid duplicate reads.

## Data and persistence

The application stores independent JSON arrays under these local-storage keys:

- `scantastic.products.v1`: products keyed by lookup GTIN (`id`) with editable `brand`, `variety`, `size`, and `displayName`, plus source records. Canonical name is derived from brand, variety, and size.
- `scantastic.scans.v1`: scan events with unique `id`, interpreted `code`, raw value, parsed GS1 `fields`, optional `productId`, `source`, `scannedAt`, and an optional lookup message.
- `scantastic.settings.v1`: viewer visibility and dimensions, scan-region percentages, and preferred camera.
- `scantastic.product-order.v1`: product list sorting preference.

JSON export uses `{ version, products, scans }`. Import merges products and scan events by ID and also accepts older flat scan arrays. Clearing products keeps scan events and unlinks them from product records.

## Lookup sources

- Open Food Facts is queried only after extracting and validating a GTIN-8/12/13/14.
- Open Library is queried for valid ISBN-13-shaped GTINs.
- GS1 application-identifier values are retained on scan events; valid AI 01/02 GTINs are preferred for lookup.

Each product source record stores a source name, status, retrieval time, source data, and an optional message. Open Food Facts not-found results are visible on the scan event.

## Deployment

GitHub Actions publishes `index.html` and the `js/` directory to GitHub Pages when `main` changes. There is no compilation step.

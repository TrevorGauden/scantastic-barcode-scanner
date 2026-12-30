# Architecture and context notes

## Overview

Scantastic is a self-contained HTML page. CSS, markup, and JavaScript live in the root [`index.html`](../index.html). The JavaScript runs in an IIFE and uses browser APIs; there is no framework, build system, or server-side database.

The main UI has two regions:

- **Viewer**: camera preview, adjustable scan region, scanner options, and resize grips.
- **Scans**: a chronological event list. Each event points to a separately stored product.

CSS uses a one-column viewer-first layout by default. At landscape orientation and 600 CSS pixels or wider, the grid changes to viewer-left / scans-right. The viewer stays left-aligned and sticky in that layout. Hiding it makes the scans list use the full row.

## Scanner flow

1. `startScannerNow` calls `getUserMedia` with an ideal environment-facing camera request before enumerating devices.
2. The browser's `BarcodeDetector` is used when available.
3. Otherwise, `fallbackLiveScan` lazily loads `html5-qrcode`. Image-file scans use the same library's file scanner.
4. Camera focus is left entirely to browser and device defaults. Do not add automatic focus constraints without a specific user request.
5. Touch swipes hide the viewer, except when they start on scanner controls or either resize grip. Hiding does not change saved dimensions.

## Data and persistence

The application stores independent JSON arrays under these local-storage keys:

- `scantastic.products.v1`: products keyed by barcode (`id`) with editable `brand`, `variety`, `size`, and `displayName`, plus source records. The displayed canonical name is derived from brand, variety, and size.
- `scantastic.scans.v1`: scan events with unique `id`, barcode (`code`), `productId`, `source`, `scannedAt`, and an optional lookup message.
- `scantastic.settings.v1`: viewer visibility and dimensions, scan-region percentages, and preferred camera.

Repeated scans create separate events and reuse the product record. Deleting a scan does not delete its product. Startup migrates the older flat scan shape into separate product and scan records.

JSON export uses `{ version, products, scans }`. CSV export includes separate product rows and scan rows. Import accepts the current formats and older flat scan arrays.

## Lookup sources

- Open Food Facts is queried for product records and fields.
- Open Library is queried for ISBN-like codes.

Each product source record stores a source name, status, retrieval time, source data, and an optional message. An Open Food Facts HTTP 404 is recorded as not found and surfaced on the scan event.

## Deployment

GitHub Actions publishes the root page to GitHub Pages when `main` changes. There is no compilation step; a JavaScript syntax check can be run by extracting the inline script and passing it to `node --check`.

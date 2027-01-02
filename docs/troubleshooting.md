# Troubleshooting

## Camera does not start

- Use the HTTPS GitHub Pages site or serve the project from `localhost`. Camera access generally requires a secure context.
- Allow camera permission in the browser's site settings, then reload.
- Open viewer options and select another camera if the default device is unavailable.
- The app displays the browser error name and message in the viewer. `NotAllowedError` commonly indicates denied permission; `NotFoundError` indicates no available camera.
- On desktop browsers without native `BarcodeDetector`, the app loads `html5-qrcode` as a fallback.

## Autofocus and scan area

Focus is not manually constrained: the browser and camera choose their defaults. The scan-window handle resizes the active decode region; the viewer's resize grip changes the viewer dimensions. These are separate controls and the active resize grip is highlighted.

The viewer has no animated scan line. A touch swipe hides it without resetting dimensions. Swipes starting on scanner controls or the scan-area resize handle are ignored.

## Layout

- Portrait: viewer first, list below.
- Landscape: viewer left and list right when there is enough room; otherwise, the list stacks below the viewer.
- When the viewer is hidden, its restore icon sits beside the list controls.

## Missing product information

Expand a scan or product to inspect lookup sources and statuses. Only check-digit-valid GTIN-8/12/13/14 values are sent to public lookups. A not-found result is cached with the product; a later scan adds another event without repeating successful or not-found lookups. Network errors are recorded under the affected source and may be retried on a later scan.

Product edits affect the shared product record, so updated brand, variety, size, and display name are shown across scans with that GTIN.

## Lost or moved data

Products, scans, and planogram layouts are stored in browser local storage; imported GLB models are in IndexedDB. Both are scoped to the current browser and site origin. Export a ZIP before clearing browser data or moving to another device; it includes the saved model binaries.

## Import problems

- Import accepts Scantastic JSON, product-list JSON, earlier `{ catalog, layouts }` stocking-app exports, and ZIP files with a product JSON manifest and GLB files.
- Product records blend by barcode. Existing populated fields and location counts are retained; imported fields fill gaps and imported metadata is added to the product's source list.
- Use **Import site models ZIP** to fetch the bundled Cooler 1 catalog and models. This requires the site to be served over HTTP(S), not opened as a `file://` URL.
- If a ZIP imports products but reports no stored models, check that its JSON model paths match `.glb` entries in the archive. Keep the GLBs and their paths together in the ZIP.

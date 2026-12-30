# Troubleshooting

## Camera does not start

- Use the HTTPS GitHub Pages site or serve the project from `localhost`. Camera access generally requires a secure context.
- Allow camera permission in the browser's site settings, then reload.
- Open viewer options and select another camera if the default device is unavailable.
- The app displays the browser error name and message in the viewer. `NotAllowedError` commonly indicates denied permission; `NotFoundError` indicates no available camera.
- On desktop browsers without native `BarcodeDetector`, the app loads `html5-qrcode` as a fallback.

## Autofocus and scan area

Focus is not manually constrained: the browser and camera choose their defaults. The scan-window handle resizes the active decode region; the viewer's resize grip changes the viewer dimensions. These are separate controls.

The viewer has no animated scan line. A touch swipe hides it without resetting its dimensions. Swipes starting on scanner controls or either resize handle are ignored so those controls remain usable.

## Layout

- Portrait: viewer first, scan details below.
- Landscape at 600 CSS pixels or wider: viewer pinned at the top left, scan details to the right.
- When the viewer is hidden, its restore icon sits beside the Scans menu button rather than floating over the page.

## Missing product information

Expand the scan to inspect each lookup source and its status. A not-found result is cached with the product; a later scan of the same barcode adds another scan event without repeating successful or not-found lookups. Network errors are recorded under the affected source and may be retried on a later scan.

Product edits affect the shared product record, so the updated brand, variety, size, and display name are shown by every scan with that barcode.

## Lost or moved data

The app stores records in browser local storage, scoped to the current browser and site origin. Use the Scans menu to export JSON or CSV before clearing browser data or moving to another device. Import merges records by their IDs.

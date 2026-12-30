# Scantastic

Scantastic is a single-page barcode scanner that looks up product information, keeps a local scan history, and supports importing and exporting records.

Live site: <https://trevorgauden.github.io/scantastic-barcode-scanner/>

## Use

- Allow camera access. The app asks for the environment-facing camera first and then lists available cameras in the viewer options.
- Scan results appear in the **Scans** list. Expand a scan to edit its product or review lookup sources.
- Use the picture icon to scan a barcode from an image file.
- Use the Scans menu to import or export JSON or CSV.
- Drag the viewer edge to resize it. Drag the scan-window handle to adjust the scan region.
- On touch screens, swipe the viewer to hide it; use the remaining restore icon to bring it back. The scan-window resize handle is excluded from that gesture.

Landscape screens at least 600 CSS pixels wide place the viewer on the left and scans on the right. Portrait screens stack the viewer above the scans.

Products and scans are stored separately in browser local storage. They are local to the browser and origin; export a backup before clearing site data or changing devices.

## Development and publishing

The app is implemented in [`index.html`](./index.html), with no build step. Open it from a local HTTP server for reliable camera access. Pushes to `main` deploy the root page to GitHub Pages through the workflow in [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml).

For implementation details, storage schemas, and diagnosis steps, see [architecture](./docs/architecture.md) and [troubleshooting](./docs/troubleshooting.md).

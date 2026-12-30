# Scantastic

Scantastic is a barcode scanner that looks up product information from public sources, keeps separate local product and scan records, and supports JSON import and export.

Live site: <https://trevorgauden.github.io/scantastic-barcode-scanner/>

## Use

- Allow camera access. The app asks for the environment-facing camera first and then lists available cameras in the viewer options.
- Switch between **Scans** and **Products**. Expand a scan or product to edit product fields or review lookup sources.
- Use the picture icon to scan a barcode from an image file.
- Use the list menu to import/export JSON or clear scans/products.
- Drag the viewer edge to resize it. Drag the scan-window handle to adjust the scan region.
- On touch screens, swipe the viewer to hide it; use the remaining restore icon to bring it back. The scan-window resize handle is excluded from that gesture.

Landscape screens place the viewer on the left when the selected viewer width leaves enough room for the list; otherwise, the list stacks below. Portrait screens stack the viewer above the list.

Products and scans are stored separately in browser local storage. They are local to the browser and origin; export a backup before clearing site data or changing devices.

## Development and publishing

The page markup is in [`index.html`](./index.html); application behavior is split across ES modules in [`js/`](./js/). Open it from a local HTTP server for reliable camera access. Pushes to `main` deploy the page and modules to GitHub Pages through the workflow in [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml).

For implementation details, storage schemas, and diagnosis steps, see [architecture](./docs/architecture.md) and [troubleshooting](./docs/troubleshooting.md).

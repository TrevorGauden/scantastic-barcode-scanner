# Scantastic

Scantastic is a barcode scanner that looks up product information from public sources, keeps separate local product and scan records, and supports JSON import and export.

Live site: <https://trevorgauden.github.io/scantastic-barcode-scanner/>

## Use

- Allow camera access. The app asks for the environment-facing camera first and then lists available cameras in the viewer options.
- Switch between **Scans**, **Products**, **Counting**, **Picking**, **Stocking**, and **Planogram**. Expand scans to review captured input and lookup information. In Products, edit product details, shelf and shelf position, display capacity, and locations; sort by first scan, alphabetically, or shelf position.
- In **Counting**, every product shows its location counts with the location name separated from its count and capacity. Choose a location and Add Unit or Subtract Unit; only products with that location change. The selected location is green for adding and red for subtracting. Damage can be counted as a location.
- In **Picking**, products with the most open display space appear first, with a separate picked line for each backstock location. Add Unit or Subtract Unit changes the picked quantity, even when a backstock count is unknown.
- In **Stocking**, each picked source is listed separately. Tap a line to adjust its picked quantity, confirm the move, or choose **Back to backstock** to send it to the product's alphabetically first backstock location. Unknown counts remain unknown after a confirmed move.
- In **Planogram**, imported 3D models appear on their shelf positions; products without a model use a simple label card. Drag products to rearrange shelf positions, and add products or shelves as needed. Expand a product in **Products** to view and rotate its 3D model. Planogram placement is optional and separate from counted inventory.
- In the operational views, the first scan highlights a product; scanning it again performs that view's click action.
- Use the picture icon to scan a barcode from an image file.
- Use the list menu to export a ZIP backup with the product/scan/planogram JSON and saved 3D models, import JSON or a ZIP catalog, load the included Cooler 1 models ZIP, clear scans/products, or clear counts. Imports blend products by barcode: existing non-empty product values and counts are kept, while imported metadata is added as a product source. Imported products without locations use their planogram display as the display location and **BS** as backstock. Product and shelf data can be imported from Scantastic JSON, product-list JSON, and the earlier stocking app's `{ catalog, layouts }` JSON export. ZIP imports accept a product JSON file with matching `.glb` assets.
- Drag the viewer edge to resize it. Drag the scan-window handle to adjust the scan region.
- On touch screens, swipe the viewer to hide it; use the remaining restore icon to bring it back. The scan-window resize handle is excluded from that gesture.

Landscape screens place the viewer on the left when the selected viewer width leaves enough room for the list; otherwise, the list stacks below. Portrait screens stack the viewer above the list.

Products, scans, and shelf layouts are stored in browser local storage; imported GLB models are kept in IndexedDB. Data is local to the browser and origin; export a ZIP backup before clearing site data or changing devices. The included models ZIP is copied to the deployed site and can be re-imported from the data menu.

## Development and publishing

The page markup is in [`index.html`](./index.html); application behavior is split across ES modules in [`js/`](./js/). Open it from a local HTTP server for reliable camera access. Pushes to `main` deploy the page, modules, and bundled Cooler 1 models ZIP to GitHub Pages through the workflow in [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml).

For implementation details, storage schemas, and diagnosis steps, see [architecture](./docs/architecture.md) and [troubleshooting](./docs/troubleshooting.md).

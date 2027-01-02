import { appendProductSources, createProductEditor } from "./product-list.js";

export function renderScanList(root, scans, products, onSaveProduct, onDeleteScan) {
  root.replaceChildren();
  if (!scans.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    root.append(empty);
    return;
  }
  scans.forEach(function (scan) {
    const product = products.find(function (item) { return item.id === scan.productId; });
    const item = document.createElement("article");
    item.className = "scan-item";
    const summary = document.createElement("button");
    summary.type = "button";
    summary.className = "scan-summary";
    summary.setAttribute("aria-expanded", "false");
    const name = document.createElement("span");
    name.className = "scan-code";
    name.textContent = (product && (product.displayName || product.canonicalName || "")) || scan.message || "Unknown item";
    const mark = document.createElement("span");
    mark.className = "expand-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = "⌄";
    summary.append(name, mark);
    const details = document.createElement("div");
    details.className = "scan-details";
    details.hidden = true;
    const rawValue = document.createElement("p");
    rawValue.className = "scan-input";
    rawValue.textContent = scan.rawCode || scan.code;
    const metadata = document.createElement("p");
    metadata.className = "scan-meta";
    metadata.textContent = (scan.source || "Camera") + " · " + new Date(scan.scannedAt).toLocaleString();
    details.append(rawValue, metadata);
    const fields = [
      ...(scan.message ? [["Lookup", scan.message]] : []),
      ...Object.entries(scan.fields || {}).map(function (entry) {
        return [entry[0].replace(/^AI \d+ — /, ""), entry[1]];
      })
    ];
    const grid = document.createElement("dl");
    grid.className = "detail-grid";
    fields.forEach(function (field) {
      const term = document.createElement("dt");
      term.textContent = field[0];
      const value = document.createElement("dd");
      value.textContent = String(field[1]);
      grid.append(term, value);
    });
    if (fields.length) details.append(grid);
    if (product) {
      details.append(createProductEditor(product, onSaveProduct));
      appendProductSources(details, product);
    }
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "small-button delete-button";
    remove.textContent = "Delete";
    remove.addEventListener("click", function () { onDeleteScan(scan.id); });
    details.append(remove);
    summary.addEventListener("click", function () {
      const expanded = !item.classList.contains("expanded");
      item.classList.toggle("expanded", expanded);
      summary.setAttribute("aria-expanded", String(expanded));
      details.hidden = !expanded;
    });
    item.append(summary, details);
    root.append(item);
  });
}

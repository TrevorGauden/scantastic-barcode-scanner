export function canonicalName(product) {
  return [product.brand, product.variety, product.size].filter(Boolean).join(" ").trim();
}

export function createProductEditor(product, onSave) {
  const form = document.createElement("form");
  form.className = "product-editor";
  [["Brand", "brand"], ["Variety", "variety"], ["Size", "size"], ["Display name", "displayName"]]
    .forEach(function (field) {
      const label = document.createElement("label");
      label.textContent = field[0];
      const input = document.createElement("input");
      input.name = field[1];
      input.value = product[field[1]] || "";
      input.autocomplete = "off";
      label.append(input);
      form.append(label);
    });
  const canonical = document.createElement("div");
  canonical.className = "product-canonical";
  canonical.textContent = "Canonical name: " + canonicalName(product);
  form.append(canonical);
  const save = document.createElement("button");
  save.type = "submit";
  save.className = "small-button";
  save.textContent = "Save product";
  form.append(save);
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    const values = new FormData(form);
    onSave(product, {
      brand: String(values.get("brand") || "").trim(),
      variety: String(values.get("variety") || "").trim(),
      size: String(values.get("size") || "").trim(),
      displayName: String(values.get("displayName") || "").trim()
    });
  });
  return form;
}

export function appendProductSources(parent, product) {
  const sourceList = document.createElement("div");
  sourceList.className = "source-list";
  (product.sources || []).forEach(function (source) {
    const sourceItem = document.createElement("section");
    sourceItem.className = "source-item";
    const heading = document.createElement("h3");
    heading.textContent = source.name + " — " + source.status;
    sourceItem.append(heading);
    if (source.retrievedAt) {
      const retrieved = document.createElement("p");
      retrieved.textContent = "Retrieved: " + new Date(source.retrievedAt).toLocaleString();
      sourceItem.append(retrieved);
    }
    if (source.message) {
      const message = document.createElement("p");
      message.textContent = source.message;
      sourceItem.append(message);
    }
    Object.entries(source.data || {}).forEach(function (entry) {
      if (entry[1] === null || entry[1] === undefined || entry[1] === "") return;
      const detail = document.createElement("p");
      const value = typeof entry[1] === "string" ? entry[1] : JSON.stringify(entry[1]);
      detail.textContent = entry[0] + ": " + value;
      sourceItem.append(detail);
    });
    sourceList.append(sourceItem);
  });
  parent.append(sourceList);
}

function firstScanTime(product, scans) {
  const times = scans.filter(function (scan) { return scan.productId === product.id; })
    .map(function (scan) { return Date.parse(scan.scannedAt); })
    .filter(Number.isFinite);
  return times.length ? Math.min(...times) : Number.POSITIVE_INFINITY;
}

export function renderProductList(root, products, scans, order, onSaveProduct) {
  root.replaceChildren();
  const sorted = products.slice().sort(function (left, right) {
    if (order === "alphabetical") {
      return (left.displayName || canonicalName(left) || left.id)
        .localeCompare(right.displayName || canonicalName(right) || right.id, undefined, { sensitivity: "base" });
    }
    const timeDifference = firstScanTime(left, scans) - firstScanTime(right, scans);
    return timeDifference || left.id.localeCompare(right.id);
  });
  if (!sorted.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    root.append(empty);
    return;
  }
  sorted.forEach(function (product) {
    const count = scans.filter(function (scan) { return scan.productId === product.id; }).length;
    const item = document.createElement("article");
    item.className = "scan-item product-item";
    const summary = document.createElement("button");
    summary.type = "button";
    summary.className = "scan-summary";
    summary.setAttribute("aria-expanded", "false");
    const title = document.createElement("span");
    title.className = "scan-code";
    title.textContent = product.displayName || canonicalName(product) || product.id;
    const barcode = document.createElement("span");
    barcode.className = "scan-name";
    barcode.textContent = product.id;
    const total = document.createElement("span");
    total.className = "product-scan-count";
    total.textContent = count + (count === 1 ? " scan" : " scans");
    const mark = document.createElement("span");
    mark.className = "expand-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = "⌄";
    summary.append(title, barcode, total, mark);
    const details = document.createElement("div");
    details.className = "scan-details";
    details.hidden = true;
    details.append(createProductEditor(product, onSaveProduct));
    appendProductSources(details, product);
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

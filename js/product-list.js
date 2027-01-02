import { appendProductModel, clearModelViewers } from "./model-viewer.js";

export function canonicalName(product) {
  return [product.brand, product.variety, product.size].filter(Boolean).join(" ").trim();
}

export function createProductEditor(product, onSave) {
  const form = document.createElement("form");
  form.className = "product-editor";
  [["Brand", "brand"], ["Variety", "variety"], ["Size", "size"], ["Display name", "displayName"],
    ["Shelf", "shelf"], ["Shelf position", "shelfPosition"]]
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
  const display = (product.locations || []).find(function (location) {
    return location.role === "display" || /display cooler/i.test(location.name);
  });
  const backstock = (product.locations || []).filter(function (location) { return location !== display; });
  const displayLabel = document.createElement("label");
  displayLabel.textContent = "Display location";
  const displayName = document.createElement("input");
  displayName.name = "displayLocation";
  displayName.value = display ? display.name : "";
  displayName.autocomplete = "off";
  displayLabel.append(displayName);
  form.append(displayLabel);
  const capacityLabel = document.createElement("label");
  capacityLabel.textContent = "Display capacity";
  const capacity = document.createElement("input");
  capacity.type = "number";
  capacity.name = "displayCapacity";
  capacity.min = "0";
  capacity.step = "1";
  capacity.value = display && Number.isFinite(display.capacity) ? String(display.capacity) : "";
  capacity.required = Boolean(displayName.value.trim());
  displayName.addEventListener("input", function () {
    capacity.required = Boolean(displayName.value.trim());
  });
  capacityLabel.append(capacity);
  form.append(capacityLabel);
  const locationsLabel = document.createElement("label");
  locationsLabel.textContent = "Backstock locations (one per line)";
  const locations = document.createElement("textarea");
  locations.name = "backstockLocations";
  locations.value = backstock.map(function (location) { return location.name; }).join("\n");
  locations.autocomplete = "off";
  locationsLabel.append(locations);
  form.append(locationsLabel);
  const canonical = document.createElement("div");
  canonical.className = "product-canonical";
  canonical.textContent = "Canonical name: " + canonicalName(product);
  form.append(canonical);
  const save = document.createElement("button");
  save.type = "submit";
  save.className = "small-button";
  save.textContent = "Save product";
  save.hidden = true;
  form.append(save);
  function currentValues() {
    const values = new FormData(form);
    return {
      brand: String(values.get("brand") || "").trim(),
      variety: String(values.get("variety") || "").trim(),
      size: String(values.get("size") || "").trim(),
      displayName: String(values.get("displayName") || "").trim(),
      shelf: String(values.get("shelf") || "").trim(),
      shelfPosition: String(values.get("shelfPosition") || "").trim(),
      displayLocation: displayName.value.trim(),
      displayCapacity: capacity.value === "" ? null : Number(capacity.value),
      backstockLocations: String(values.get("backstockLocations") || "").split(/\r?\n/).map(function (name) { return name.trim(); }).filter(Boolean),
    };
  }
  const originalDisplay = display;
  const original = JSON.stringify({
    brand: product.brand || "",
    variety: product.variety || "",
    size: product.size || "",
    displayName: product.displayName || "",
    shelf: product.shelf || "",
    shelfPosition: product.shelfPosition || "",
    displayLocation: originalDisplay ? originalDisplay.name : "",
    displayCapacity: originalDisplay && Number.isFinite(originalDisplay.capacity) ? originalDisplay.capacity : null,
    backstockLocations: backstock.map(function (location) { return location.name; })
  });
  form.addEventListener("input", updateSaveVisibility);
  form.addEventListener("change", updateSaveVisibility);
  function updateSaveVisibility() {
    save.hidden = JSON.stringify(currentValues()) === original;
  }
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    onSave(product, currentValues());
  });
  return form;
}

export function appendProductSources(parent, product) {
  const sourceList = document.createElement("div");
  sourceList.className = "source-list";
  const sources = product.sources || [];
  if (!sources.length) {
    const empty = document.createElement("p");
    empty.className = "stock-note";
    empty.textContent = "No information sources checked yet.";
    sourceList.append(empty);
  }
  sources.forEach(function (source) {
    const sourceItem = document.createElement("section");
    sourceItem.className = "source-item";
    const heading = document.createElement("h3");
    heading.textContent = source.name + " — " + source.status;
    sourceItem.append(heading);
    if (source.retrievedAt) {
      const retrieved = document.createElement("p");
      retrieved.textContent = (source.status === "pending" || source.status === "error" ? "Attempted: " : "Checked: ") +
        new Date(source.retrievedAt).toLocaleString();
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

export function renderProductList(root, products, scans, order, onSaveProduct, getModelAsset, onModelError) {
  clearModelViewers(root);
  root.replaceChildren();
  const sorted = products.slice().sort(function (left, right) {
    if (order === "shelf-position") {
      const shelfDifference = compareOptionalShelfValue(left.shelf, right.shelf);
      if (shelfDifference) return shelfDifference;
      const positionDifference = compareOptionalShelfValue(left.shelfPosition, right.shelfPosition);
      if (positionDifference) return positionDifference;
      return alphabetize(left, right);
    }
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
    const mark = document.createElement("span");
    mark.className = "expand-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = "⌄";
    summary.append(title, barcode, mark);
    const details = document.createElement("div");
    details.className = "scan-details";
    details.hidden = true;
    const modelHost = document.createElement("div");
    modelHost.className = "product-model-host";
    details.append(modelHost);
    details.append(createProductEditor(product, onSaveProduct));
    appendProductSources(details, product);
    summary.addEventListener("click", function () {
      const expanded = !item.classList.contains("expanded");
      item.classList.toggle("expanded", expanded);
      summary.setAttribute("aria-expanded", String(expanded));
      details.hidden = !expanded;
      if (expanded && getModelAsset && modelHost.dataset.requested !== "true") {
        modelHost.dataset.requested = "true";
        appendProductModel(modelHost, product.id, product.displayName || canonicalName(product) || product.id,
          getModelAsset, {
            className: "product-model-viewer",
            cameraControls: true,
            onError: onModelError
          });
      }
    });
    item.append(summary, details);
    root.append(item);
  });
}

const shelfCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function compareOptionalShelfValue(leftValue, rightValue) {
  const left = String(leftValue || "").trim();
  const right = String(rightValue || "").trim();
  if (!left && right) return 1;
  if (!right && left) return -1;
  return shelfCollator.compare(left, right);
}

function productName(product) {
  return product.displayName || canonicalName(product) || product.id;
}

function alphabetize(left, right) {
  return productName(left).localeCompare(productName(right), undefined, { sensitivity: "base" });
}

function displayLocation(product) {
  return (product.locations || []).find(function (location) { return location.role === "display"; });
}

function backstockLocations(product) {
  return (product.locations || []).filter(function (location) { return location.role !== "display"; });
}

function displaySpace(product) {
  const display = displayLocation(product);
  if (!display || !Number.isFinite(display.capacity) || !Number.isFinite(display.quantity)) return null;
  return Math.max(0, display.capacity - display.quantity);
}

function fulfillableQuantity(product) {
  const space = displaySpace(product);
  if (space === null) return null;
  const available = backstockLocations(product).reduce(function (sum, location) {
    return sum + (Number.isFinite(location.quantity) ? location.quantity : 0);
  }, 0);
  return Math.min(space, available);
}

export function locationNames(products) {
  const names = new Map();
  products.forEach(function (product) {
    (product.locations || []).forEach(function (location) {
      const key = location.name.toLocaleLowerCase();
      if (!names.has(key)) names.set(key, location.name);
    });
  });
  return Array.from(names.values()).sort(function (left, right) {
    return left.localeCompare(right, undefined, { sensitivity: "base" });
  });
}

export function renderCountList(root, products, locationName, adjustmentMode, onAdjust) {
  root.replaceChildren();
  const selectedLocation = String(locationName || "").trim().toLocaleLowerCase();
  const sorted = products.filter(function (product) {
    return selectedLocation ? (product.locations || []).some(function (location) {
      return String(location.name || "").trim().toLocaleLowerCase() === selectedLocation;
    }) : false;
  }).slice().sort(alphabetize);
  if (!sorted.length) {
    const empty = document.createElement("div");
    empty.className = "count-empty";
    empty.textContent = selectedLocation
      ? "No products are assigned to this location."
      : "Add a location to start counting.";
    root.append(empty);
    return;
  }
  sorted.forEach(function (product) {
    const locations = (product.locations || []).slice().sort(function (left, right) {
      return left.name.localeCompare(right.name, undefined, { sensitivity: "base" });
    });
    const selectedIndex = (product.locations || []).findIndex(function (location) {
      return location.name.toLocaleLowerCase() === locationName.toLocaleLowerCase();
    });
    const row = document.createElement("button");
    row.type = "button";
    row.className = "count-row";
    row.dataset.productId = product.id;
    row.setAttribute("aria-label", productName(product) + (selectedIndex < 0
      ? ", no " + locationName + " location"
      : ", " + (adjustmentMode === "add" ? "add one at " : "subtract one at ") + locationName));
    const name = document.createElement("strong");
    name.className = "count-product";
    name.textContent = productName(product);
    const locationList = document.createElement("span");
    locationList.className = "count-locations";
    locations.forEach(function (location) {
      const place = document.createElement("span");
      const selected = location.name.toLocaleLowerCase() === locationName.toLocaleLowerCase();
      place.className = "count-place" + (selected ? " is-selected " + adjustmentMode : "");
      const placeName = document.createElement("span");
      placeName.className = "count-place-name";
      placeName.textContent = location.name;
      const separator = document.createElement("span");
      separator.className = "count-place-separator";
      separator.setAttribute("aria-hidden", "true");
      const countLabel = document.createElement("span");
      countLabel.className = "count-place-label";
      countLabel.textContent = "Count:";
      const quantity = document.createElement("strong");
      quantity.className = "count-place-value";
      quantity.textContent = Number.isFinite(location.quantity) ? String(location.quantity) : "—";
      place.append(placeName, separator, countLabel, quantity);
      if (location.role === "display" && Number.isFinite(location.capacity)) {
        const capacitySeparator = document.createElement("span");
        capacitySeparator.className = "count-place-separator";
        capacitySeparator.setAttribute("aria-hidden", "true");
        const capacityLabel = document.createElement("span");
        capacityLabel.className = "count-place-label";
        capacityLabel.textContent = "Capacity:";
        const capacity = document.createElement("span");
        capacity.className = "count-place-capacity-value";
        capacity.textContent = String(location.capacity);
        place.append(capacitySeparator, capacityLabel, capacity);
      }
      locationList.append(place);
    });
    row.append(name, locationList);
    row.addEventListener("click", function () {
      if (selectedIndex >= 0) onAdjust(product, selectedIndex, adjustmentMode);
    });
    root.append(row);
  });
}

export function renderPickingList(root, products, order, adjustmentMode, onAdjustPick) {
  root.replaceChildren();
  const sorted = products.filter(function (product) {
    return displayLocation(product) && backstockLocations(product).length;
  }).slice().sort(function (left, right) {
    if (order === "most-empty") {
      const leftSpace = displaySpace(left);
      const rightSpace = displaySpace(right);
      if (leftSpace === null && rightSpace !== null) return 1;
      if (rightSpace === null && leftSpace !== null) return -1;
      if (leftSpace !== null && rightSpace !== null && leftSpace !== rightSpace) return rightSpace - leftSpace;
      const leftFulfillable = fulfillableQuantity(left);
      const rightFulfillable = fulfillableQuantity(right);
      if (leftFulfillable === null && rightFulfillable !== null) return 1;
      if (rightFulfillable === null && leftFulfillable !== null) return -1;
      if (leftFulfillable !== null && rightFulfillable !== null && leftFulfillable !== rightFulfillable) {
        return rightFulfillable - leftFulfillable;
      }
    }
    return alphabetize(left, right);
  });
  if (!sorted.length) {
    const empty = document.createElement("div");
    empty.className = "pick-empty";
    empty.textContent = "Set a display location and at least one backstock location in Products.";
    root.append(empty);
    return;
  }
  sorted.forEach(function (product) {
    const locations = backstockLocations(product).slice().sort(function (left, right) {
      return left.name.localeCompare(right.name, undefined, { sensitivity: "base" });
    });
    locations.forEach(function (location) {
      const plan = (product.movePlans || []).find(function (move) {
        return move.sourceLocation === location.name;
      });
      const row = document.createElement("article");
      row.className = "scan-item pick-row" + (plan ? " is-picked" : "");
      row.dataset.productId = product.id;
      row.dataset.pickSource = location.name;
      const name = document.createElement("strong");
      name.className = "pick-product";
      name.textContent = productName(product);
      const locationName = document.createElement("span");
      locationName.className = "pick-status";
      locationName.textContent = location.name + ": " +
        (Number.isFinite(location.quantity) ? location.quantity : "—");
      const picked = document.createElement("button");
      picked.type = "button";
      picked.className = "small-button pick-toggle";
      picked.textContent = "Picked " + (plan ? plan.quantity : 0);
      picked.setAttribute("aria-label", "Picked " + (plan ? plan.quantity : 0) + " " +
        productName(product) + " from " + location.name);
      row.append(name, locationName, picked);
      row.addEventListener("click", function () { onAdjustPick(product, location.name, adjustmentMode); });
      root.append(row);
    });
  });
}

export function renderStockingList(root, products, adjustmentMode, onAdjustMove, onToggleDirection, onConfirmMove, onRemoveMove) {
  root.replaceChildren();
  const selected = products.reduce(function (moves, product) {
    (product.movePlans || []).forEach(function (plan) { moves.push({ product: product, plan: plan }); });
    return moves;
  }, []).sort(function (left, right) {
    return alphabetize(left.product, right.product) ||
      left.plan.sourceLocation.localeCompare(right.plan.sourceLocation, undefined, { sensitivity: "base" });
  });
  if (!selected.length) {
    const empty = document.createElement("div");
    empty.className = "move-empty";
    empty.textContent = "No picked products. Choose items in Picking.";
    root.append(empty);
    return;
  }
  selected.forEach(function (entry) {
    const product = entry.product;
    const plan = entry.plan;
    const display = displayLocation(product);
    const backstock = backstockLocations(product).slice().sort(function (left, right) {
      return left.name.localeCompare(right.name, undefined, { sensitivity: "base" });
    });
    const firstBackstock = backstock[0];
    const sourceName = plan.backToBackstock ? display.name : plan.sourceLocation;
    const destinationName = plan.backToBackstock ? firstBackstock.name : display.name;
    const source = (product.locations || []).find(function (location) { return location.name === sourceName; });
    const destination = (product.locations || []).find(function (location) { return location.name === destinationName; });
    const invalid = !source || !destination || source === destination ||
      (Number.isFinite(source && source.quantity) && plan.quantity > source.quantity) ||
      (destination && destination.role === "display" && Number.isFinite(destination.capacity) &&
        Number.isFinite(destination.quantity) &&
        plan.quantity > destination.capacity - destination.quantity);
    const item = document.createElement("article");
    item.className = "scan-item stock-item";
    item.dataset.productId = product.id;
    item.dataset.moveSource = plan.sourceLocation;
    const row = document.createElement("div");
    row.className = "move-row";
    const name = document.createElement("strong");
    name.className = "move-product";
    name.textContent = productName(product);
    const route = document.createElement("span");
    route.className = "move-route";
    route.textContent = (sourceName || "—") + " → " + (destinationName || "—") +
      (plan.backToBackstock ? " (back to backstock)" : "");
    const controls = document.createElement("div");
    controls.className = "move-controls";
    const units = document.createElement("button");
    units.type = "button";
    units.className = "small-button move-units";
    units.textContent = "Picked " + plan.quantity;
    units.setAttribute("aria-label", "Adjust picked quantity for " + productName(product) +
      " from " + plan.sourceLocation);
    const direction = document.createElement("button");
    direction.type = "button";
    direction.className = "small-button move-direction";
    direction.textContent = plan.backToBackstock ? "To display" : "Back to backstock: " + (firstBackstock ? firstBackstock.name : "");
    direction.setAttribute("aria-pressed", String(Boolean(plan.backToBackstock)));
    direction.disabled = !firstBackstock;
    const confirm = document.createElement("button");
    confirm.type = "button";
    confirm.className = "small-button";
    confirm.textContent = "Confirm move";
    confirm.disabled = invalid;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "small-button";
    remove.textContent = "Remove";
    const note = document.createElement("span");
    note.className = "move-note";
    note.textContent = !Number.isFinite(source && source.quantity) ||
      !Number.isFinite(destination && destination.quantity)
      ? "Unknown counts stay unknown after confirmation"
      : "";
    direction.addEventListener("click", function (event) {
      event.stopPropagation();
      onToggleDirection(product, plan.sourceLocation);
    });
    confirm.addEventListener("click", function (event) {
      event.stopPropagation();
      onConfirmMove(product, plan.sourceLocation);
    });
    remove.addEventListener("click", function (event) {
      event.stopPropagation();
      onRemoveMove(product, plan.sourceLocation);
    });
    row.addEventListener("click", function () {
      onAdjustMove(product, plan.sourceLocation, adjustmentMode);
    });
    controls.append(units, direction, confirm, remove, note);
    row.append(name, route, controls);
    item.append(row);
    root.append(item);
  });
}

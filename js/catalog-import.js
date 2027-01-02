function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function firstValue(record, names) {
  for (const name of names) {
    const value = record[name];
    if (value !== undefined && value !== null && String(value).trim()) return value;
  }
  return "";
}

function normalizedShelf(value) {
  const shelf = String(value || "").trim();
  const match = shelf.match(/shelf\s+(\d+)/i);
  return match ? "Shelf " + match[1] : shelf || "Shelf 1";
}

function positionNumber(value, fallback) {
  const match = String(value || "").match(/position\s+(\d+)/i);
  return match ? Number(match[1]) : fallback;
}

function facingCount(value) {
  const match = String(value || "").match(/\((\d+)\s+facings?\)/i) ||
    String(value || "").match(/(\d+)\s+facings?/i);
  return match ? Math.max(1, Math.min(20, Number(match[1]))) : 1;
}

function modelPath(record) {
  const explicit = firstValue(record, [
    "model_file", "model_path", "model_3d", "3d_model", "model_glb", "glb_file", "glb", "mesh", "model_url", "model"
  ]);
  if (explicit) return String(explicit).trim();
  const matchingValue = Object.values(record).find(function (value) {
    return typeof value === "string" && /\.(glb|gltf)$/i.test(value.trim());
  });
  return matchingValue ? matchingValue.trim() : "";
}

function sourceData(record) {
  const values = {
    Brand: firstValue(record, ["brand", "Brand"]),
    "Product name": firstValue(record, ["product_name", "name", "Name", "n", "displayName"]),
    Size: firstValue(record, ["size", "Size"]),
    UPC: firstValue(record, ["upc", "UPC", "barcode", "gtin", "GTIN"]),
    "Package type": firstValue(record, ["package_type", "PackageType", "Type"]),
    Display: firstValue(record, ["display", "Display"]),
    Shelf: firstValue(record, ["shelf", "Shelf"]),
    Position: firstValue(record, ["position", "Position", "shelfPosition"]),
    "Model file": modelPath(record)
  };
  return Object.fromEntries(Object.entries(values).filter(function (entry) {
    return entry[1] !== "";
  }));
}

function sourceRecord(name, data) {
  return {
    name: name,
    status: "found",
    retrievedAt: new Date().toISOString(),
    message: "Imported product information",
    data: data
  };
}

function normalizedProduct(record, sourceName, idHint) {
  if (!isRecord(record)) return null;
  const rawId = firstValue(record, ["upc", "UPC", "barcode", "gtin", "GTIN", "id", "ID"]) || idHint;
  const id = String(rawId || "").trim().replace(/^item_/i, "");
  if (!id) return null;

  const nativeProduct = typeof record.displayName === "string" && Array.isArray(record.sources);
  const product = nativeProduct ? Object.assign({}, record) : {
    id: id,
    brand: String(firstValue(record, ["brand", "Brand"])).trim(),
    variety: String(firstValue(record, ["variety", "product_name", "name", "Name", "n"])).trim(),
    size: String(firstValue(record, ["size", "Size"])).trim(),
    displayName: String(firstValue(record, ["displayName", "product_name", "name", "Name", "n"])).trim(),
    displayNameManual: false,
    shelf: String(firstValue(record, ["shelf", "Shelf"])).trim(),
    shelfPosition: String(firstValue(record, ["shelfPosition", "position", "Position"])).trim(),
    planogramDisplayName: String(firstValue(record, ["planogramDisplayName", "display", "Display"])).trim(),
    sources: []
  };

  product.id = id;
  product.brand = typeof product.brand === "string" ? product.brand : "";
  product.variety = typeof product.variety === "string" ? product.variety : "";
  product.size = typeof product.size === "string" ? product.size : "";
  product.displayName = typeof product.displayName === "string" ? product.displayName : "";
  product.sources = Array.isArray(product.sources) ? product.sources.filter(isRecord) : [];
  product.modelPath = modelPath(record) || (typeof record.modelPath === "string" ? record.modelPath : "");
  if (!product.shelf) product.shelf = String(firstValue(record, ["shelf", "Shelf"])).trim();
  if (!product.shelfPosition) product.shelfPosition = String(firstValue(record, ["shelfPosition", "position", "Position"])).trim();
  if (!product.planogramDisplayName) {
    product.planogramDisplayName = String(firstValue(record, ["planogramDisplayName", "display", "Display"])).trim();
  }

  const importedData = sourceData(record);
  if (Object.keys(importedData).length) product.sources.push(sourceRecord(sourceName, importedData));
  return product;
}

function createLayout() {
  return { displays: [] };
}

function findOrCreateDisplay(planogram, name) {
  let display = planogram.displays.find(function (item) { return item.name === name; });
  if (!display) {
    display = { name: name, shelves: [] };
    planogram.displays.push(display);
  }
  return display;
}

function findOrCreateShelf(display, name) {
  let shelf = display.shelves.find(function (item) { return item.name === name; });
  if (!shelf) {
    shelf = { name: name, slots: [] };
    display.shelves.push(shelf);
  }
  return shelf;
}

function slotId(prefix, index) {
  return prefix + ":" + index;
}

function planogramFromProducts(products, sourceName) {
  const grouped = new Map();
  products.forEach(function (product, index) {
    if (!product.shelf && !product.shelfPosition && !product.planogramDisplayName) return;
    const displayName = product.planogramDisplayName || "Imported Display";
    const shelfName = normalizedShelf(product.shelf);
    const position = positionNumber(product.shelfPosition, index + 1);
    const key = displayName + "\u0000" + shelfName;
    if (!grouped.has(key)) grouped.set(key, { displayName: displayName, shelfName: shelfName, products: [] });
    grouped.get(key).products.push({ product: product, position: position, index: index });
  });

  const planogram = createLayout();
  grouped.forEach(function (group) {
    const display = findOrCreateDisplay(planogram, group.displayName);
    const shelf = findOrCreateShelf(display, group.shelfName);
    group.products.sort(function (left, right) {
      return left.position - right.position || left.index - right.index;
    }).forEach(function (entry) {
      const count = facingCount(entry.product.shelfPosition);
      for (let facing = 0; facing < count; facing++) {
        shelf.slots.push({
          id: slotId([sourceName, group.displayName, group.shelfName, entry.position, entry.product.id].join(":"),
            facing),
          originKey: [sourceName, entry.product.id, group.shelfName, entry.position, facing].join(":"),
          productId: entry.product.id,
          stocked: true
        });
      }
    });
  });
  return planogram;
}

function productsFromLegacyCatalog(catalog, sourceName) {
  const products = [];
  const keyToId = new Map();
  Object.entries(catalog).forEach(function (entry) {
    const key = entry[0];
    const raw = entry[1];
    if (!isRecord(raw)) return;
    const product = normalizedProduct(raw, sourceName, raw.upc || raw.id || key);
    if (!product) return;
    if (!product.variety) product.variety = String(firstValue(raw, ["n", "name", "product_name"])).trim();
    if (!product.displayName) product.displayName = product.variety;
    if (!product.brand) product.brand = String(firstValue(raw, ["brand", "Brand"])).trim();
    if (!product.size) product.size = String(firstValue(raw, ["size", "Size"])).trim();
    products.push(product);
    keyToId.set(key, product.id);
    if (raw.id) keyToId.set(String(raw.id), product.id);
  });
  return { products: products, keyToId: keyToId };
}

function planogramFromLegacyLayouts(layouts, keyToId) {
  const planogram = createLayout();
  Object.entries(layouts).forEach(function (displayEntry) {
    const display = findOrCreateDisplay(planogram, displayEntry[0]);
    const shelves = isRecord(displayEntry[1]) && isRecord(displayEntry[1].shelves)
      ? displayEntry[1].shelves
      : {};
    Object.entries(shelves).forEach(function (shelfEntry) {
      const shelf = findOrCreateShelf(display, normalizedShelf("Shelf " + shelfEntry[0]));
      if (!Array.isArray(shelfEntry[1])) return;
      shelfEntry[1].forEach(function (space, index) {
        if (!isRecord(space)) return;
        const productId = keyToId.get(String(space.key)) || "";
        shelf.slots.push({
          id: String(space.uid || slotId(displayEntry[0] + ":" + shelf.name, index)),
          originKey: "legacy:" + displayEntry[0] + ":" + shelf.name + ":" +
            String(space.uid || index) + ":" + index,
          productId: productId,
          stocked: space.stocked !== false
        });
      });
    });
  });
  return planogram;
}

function addPlanogramMetadata(products, planogram) {
  const productById = new Map(products.map(function (product) { return [product.id, product]; }));
  planogram.displays.forEach(function (display) {
    display.shelves.forEach(function (shelf) {
      let index = 0;
      while (index < shelf.slots.length) {
        const slot = shelf.slots[index];
        if (!slot.stocked || !slot.productId || !productById.has(slot.productId)) {
          index++;
          continue;
        }
        let end = index + 1;
        while (end < shelf.slots.length && shelf.slots[end].stocked &&
            shelf.slots[end].productId === slot.productId) end++;
        const product = productById.get(slot.productId);
        if (!product.shelf) product.shelf = shelf.name;
        if (!product.shelfPosition) {
          const facings = end - index;
          product.shelfPosition = "Position " + (index + 1) + " from left (" + facings +
            (facings === 1 ? " facing)" : " facings)");
        }
        if (!product.planogramDisplayName) product.planogramDisplayName = display.name;
        index = end;
      }
    });
  });
}

function addImportedLocations(products) {
  products.forEach(function (product) {
    const locations = Array.isArray(product.locations) ? product.locations.slice() : [];
    const display = locations.find(function (location) { return location.role === "display"; });
    const displayName = display ? display.name : String(product.planogramDisplayName || "").trim();
    if (displayName && !display) {
      locations.push({ name: displayName, role: "display", quantity: null, capacity: null });
    }
    const hasBackstock = locations.some(function (location) { return location.role !== "display"; });
    if (!hasBackstock && displayName.toLocaleLowerCase() !== "bs") {
      locations.push({ name: "BS", role: "backstock", quantity: null, capacity: null });
    }
    product.locations = locations;
  });
}

function mergeSourceLists(existing, incoming) {
  const result = Array.isArray(existing) ? existing.slice() : [];
  (Array.isArray(incoming) ? incoming : []).forEach(function (source) {
    if (!isRecord(source)) return;
    const fingerprint = JSON.stringify([source.name || "", source.status || "", source.data || {}]);
    const found = result.some(function (item) {
      return isRecord(item) &&
        JSON.stringify([item.name || "", item.status || "", item.data || {}]) === fingerprint;
    });
    if (!found) result.push(source);
  });
  return result;
}

export function mergeProduct(existing, incoming) {
  const result = Object.assign({}, existing);
  Object.entries(incoming).forEach(function (entry) {
    const key = entry[0];
    const value = entry[1];
    if (key === "sources") {
      result.sources = mergeSourceLists(result.sources, value);
    } else if (key === "locations" && Array.isArray(value)) {
      const locations = Array.isArray(result.locations) ? result.locations.slice() : [];
      value.forEach(function (location) {
        if (!isRecord(location) || !location.name) return;
        const existingLocation = locations.find(function (item) {
          return item.name.toLocaleLowerCase() === location.name.toLocaleLowerCase();
        });
        if (!existingLocation) locations.push(location);
      });
      result.locations = locations;
    } else if (key === "movePlans" && Array.isArray(value)) {
      const moves = Array.isArray(result.movePlans) ? result.movePlans.slice() : [];
      value.forEach(function (move) {
        if (isRecord(move) && !moves.some(function (item) {
          return item.sourceLocation === move.sourceLocation;
        })) moves.push(move);
      });
      result.movePlans = moves;
    } else if ((result[key] === undefined || result[key] === null || result[key] === "") &&
        value !== undefined && value !== null && value !== "") {
      result[key] = value;
    }
  });
  result.sources = mergeSourceLists(existing.sources, incoming.sources);
  return result;
}

export function mergePlanograms(existing, incoming) {
  const result = isRecord(existing) && Array.isArray(existing.displays)
    ? JSON.parse(JSON.stringify(existing))
    : createLayout();
  if (!isRecord(incoming) || !Array.isArray(incoming.displays)) return result;
  const existingOrigins = new Set();
  result.displays.forEach(function (display) {
    (display.shelves || []).forEach(function (shelf) {
      (shelf.slots || []).forEach(function (slot) {
        if (slot.originKey) existingOrigins.add(slot.originKey);
      });
    });
  });

  incoming.displays.forEach(function (incomingDisplay) {
    if (!isRecord(incomingDisplay) || typeof incomingDisplay.name !== "string") return;
    const display = findOrCreateDisplay(result, incomingDisplay.name);
    (Array.isArray(incomingDisplay.shelves) ? incomingDisplay.shelves : []).forEach(function (incomingShelf) {
      if (!isRecord(incomingShelf) || typeof incomingShelf.name !== "string") return;
      const shelf = findOrCreateShelf(display, incomingShelf.name);
      (Array.isArray(incomingShelf.slots) ? incomingShelf.slots : []).forEach(function (slot) {
        if (!isRecord(slot)) return;
        if (slot.originKey && existingOrigins.has(slot.originKey)) return;
        shelf.slots.push({
          id: String(slot.id || slotId(incomingShelf.name, shelf.slots.length)),
          originKey: typeof slot.originKey === "string" ? slot.originKey : "",
          productId: typeof slot.productId === "string" ? slot.productId : "",
          stocked: slot.stocked !== false
        });
        if (slot.originKey) existingOrigins.add(slot.originKey);
      });
    });
  });
  return result;
}

export function parseImportData(value, sourceName) {
  const name = sourceName || "Imported catalog";
  if (isRecord(value) && isRecord(value.catalog) && isRecord(value.layouts)) {
    const legacy = productsFromLegacyCatalog(value.catalog, name);
    const planogram = planogramFromLegacyLayouts(value.layouts, legacy.keyToId);
    addPlanogramMetadata(legacy.products, planogram);
    addImportedLocations(legacy.products);
    return {
      products: legacy.products,
      scans: [],
      planogram: planogram
    };
  }

  let rows = [];
  let scans = [];
  let planogram = null;
  if (Array.isArray(value)) {
    if (value.every(function (item) { return isRecord(item) && typeof item.code === "string" && typeof item.scannedAt === "string"; })) {
      scans = value;
    } else {
      rows = value;
    }
  } else if (isRecord(value)) {
    rows = Array.isArray(value.products) ? value.products :
      Array.isArray(value.data) ? value.data :
        Array.isArray(value.catalog) ? value.catalog : [];
    scans = Array.isArray(value.scans) ? value.scans : [];
    planogram = isRecord(value.planogram) ? value.planogram : null;
  }

  const products = rows.map(function (row) { return normalizedProduct(row, name); }).filter(Boolean);
  if (!planogram) planogram = planogramFromProducts(products, name);
  addPlanogramMetadata(products, planogram);
  addImportedLocations(products);
  return { products: products, scans: scans, planogram: planogram || createLayout() };
}

import assert from "node:assert/strict";
import test from "node:test";
import { mergePlanograms, mergeProduct, parseImportData } from "../js/catalog-import.js";

test("imports shelf products, facings, and model source data", function () {
  const imported = parseImportData([{
    brand: "Example",
    product_name: "Plain Yogurt",
    size: "32 oz",
    upc: "012345678905",
    display: "Cooler 1",
    shelf: "Shelf 2 (Middle Shelf)",
    position: "Position 3 from left (2 facings)",
    model_glb: "models/example.glb"
  }], "models.zip");

  assert.equal(imported.products.length, 1);
  assert.equal(imported.products[0].id, "012345678905");
  assert.equal(imported.products[0].modelPath, "models/example.glb");
  assert.equal(imported.products[0].sources[0].name, "models.zip");
  assert.equal(imported.planogram.displays[0].name, "Cooler 1");
  assert.deepEqual(imported.products[0].locations, [
    { name: "Cooler 1", role: "display", quantity: null, capacity: null },
    { name: "BS", role: "backstock", quantity: null, capacity: null }
  ]);
  assert.deepEqual(
    imported.planogram.displays[0].shelves[0].slots.map(function (slot) { return slot.productId; }),
    ["012345678905", "012345678905"]
  );
});

test("imports the earlier stocking app catalog and layout export", function () {
  const imported = parseImportData({
    catalog: {
      item_012345678905: {
        id: "item_012345678905",
        upc: "012345678905",
        brand: "Example",
        n: "Yogurt",
        size: "32 oz"
      }
    },
    layouts: {
      "Cooler 1": {
        shelves: {
          1: [
            { uid: "slot-a", key: "item_012345678905", stocked: true },
            { uid: "slot-b", key: "item_012345678905", stocked: false }
          ]
        }
      }
    }
  }, "legacy.json");

  assert.equal(imported.products[0].id, "012345678905");
  assert.equal(imported.products[0].displayName, "Yogurt");
  assert.equal(imported.products[0].shelf, "Shelf 1");
  assert.match(imported.products[0].shelfPosition, /Position 1/);
  assert.equal(imported.products[0].planogramDisplayName, "Cooler 1");
  assert.deepEqual(imported.products[0].locations, [
    { name: "Cooler 1", role: "display", quantity: null, capacity: null },
    { name: "BS", role: "backstock", quantity: null, capacity: null }
  ]);
  assert.deepEqual(
    imported.planogram.displays[0].shelves[0].slots.map(function (slot) { return slot.stocked; }),
    [true, false]
  );
});

test("uses planogram display names for default locations on imported products", function () {
  const imported = parseImportData({
    products: [{
      id: "012345678905",
      displayName: "Yogurt",
      sources: []
    }],
    planogram: {
      displays: [{
        name: "Cooler 2",
        shelves: [{
          name: "Shelf 1",
          slots: [{ id: "slot-1", productId: "012345678905", stocked: true }]
        }]
      }]
    }
  }, "catalog.json");

  assert.equal(imported.products[0].planogramDisplayName, "Cooler 2");
  assert.deepEqual(imported.products[0].locations, [
    { name: "Cooler 2", role: "display", quantity: null, capacity: null },
    { name: "BS", role: "backstock", quantity: null, capacity: null }
  ]);
});

test("blends missing fields and sources without replacing existing counts", function () {
  const imported = parseImportData([{
    brand: "New Brand",
    product_name: "New Name",
    size: "12 oz",
    upc: "012345678905"
  }], "catalog.json").products[0];
  const current = {
    id: "012345678905",
    brand: "User Brand",
    variety: "",
    displayName: "User Name",
    size: "",
    sources: [{ name: "Existing source", status: "found", data: { Name: "Existing" } }],
    locations: [{ name: "Display", role: "display", quantity: 7, capacity: 12 }]
  };

  const blended = mergeProduct(current, imported);
  assert.equal(blended.brand, "User Brand");
  assert.equal(blended.displayName, "User Name");
  assert.equal(blended.variety, "New Name");
  assert.equal(blended.size, "12 oz");
  assert.equal(blended.locations[0].quantity, 7);
  assert.equal(blended.locations[0].capacity, 12);
  assert.deepEqual(blended.sources.map(function (source) { return source.name; }),
    ["Existing source", "catalog.json"]);
});

test("does not duplicate the same imported planogram slots", function () {
  const imported = parseImportData([{
    brand: "Example",
    product_name: "Yogurt",
    upc: "012345678905",
    display: "Cooler 1",
    shelf: "Shelf 1",
    position: "Position 1"
  }], "catalog.zip").planogram;

  const merged = mergePlanograms(mergePlanograms(null, imported), imported);
  assert.equal(merged.displays[0].shelves[0].slots.length, 1);
});

test("keeps slot IDs unique when a product appears on multiple shelves", function () {
  const imported = parseImportData([
    { brand: "Example", product_name: "Yogurt", upc: "012345678905", display: "Cooler 1", shelf: "Shelf 1" },
    { brand: "Example", product_name: "Yogurt", upc: "012345678905", display: "Cooler 1", shelf: "Shelf 2" }
  ], "catalog.zip").planogram;

  const slotIds = imported.displays[0].shelves.flatMap(function (shelf) {
    return shelf.slots.map(function (slot) { return slot.id; });
  });
  assert.equal(new Set(slotIds).size, 2);
});

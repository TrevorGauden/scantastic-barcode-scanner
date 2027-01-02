import { appendProductModel, clearModelViewers } from "./model-viewer.js";

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function displayProductName(product) {
  return product.displayName || [product.brand, product.variety, product.size].filter(Boolean).join(" ") || product.id;
}

function shelfSort(left, right) {
  return left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: "base" });
}

export function planogramDisplayNames(planogram) {
  return (planogram.displays || []).map(function (display) { return display.name; })
    .sort(function (left, right) { return left.localeCompare(right, undefined, { sensitivity: "base" }); });
}

export function planogramShelfNames(planogram, displayName) {
  const display = (planogram.displays || []).find(function (item) { return item.name === displayName; });
  return display ? display.shelves.map(function (shelf) { return shelf.name; })
    .sort(function (left, right) {
      return left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" });
    }) : [];
}

export function renderPlanogram(root, planogram, products, displayName, callbacks) {
  clearModelViewers(root);
  root.replaceChildren();

  const display = (planogram.displays || []).find(function (item) { return item.name === displayName; });
  if (!display || !display.shelves.length) {
    root.append(createElement("p", "planogram-empty",
      "No shelf layout yet. Import a shelf list or add products to a planogram from the controls above."));
    return;
  }

  const productById = new Map(products.map(function (product) { return [product.id, product]; }));
  const shelvesPanel = createElement("div", "planogram-shelves");
  const sortedShelves = display.shelves.slice().sort(shelfSort);
  const modelSlots = [];

  sortedShelves.forEach(function (shelf) {
    const row = createElement("section", "planogram-shelf");
    const heading = createElement("h2", "planogram-shelf-title", shelf.name);
    const lane = createElement("div", "planogram-lane");
    lane.dataset.display = display.name;
    lane.dataset.shelf = shelf.name;
    lane.addEventListener("dragover", function (event) { event.preventDefault(); });
    lane.addEventListener("drop", function (event) {
      event.preventDefault();
      const payload = event.dataTransfer.getData("application/json");
      if (!payload) return;
      callbacks.onMove(JSON.parse(payload), display.name, shelf.name, "");
    });

    lane.append(createElement("button", "planogram-insertion"));
    const firstInsertion = lane.lastElementChild;
    firstInsertion.type = "button";
    firstInsertion.dataset.index = "0";
    firstInsertion.setAttribute("aria-label", "Add product to shelf");
    firstInsertion.addEventListener("click", function () {
      callbacks.onAddAt(display.name, shelf.name, 0);
    });

    shelf.slots.forEach(function (slot, index) {
      const product = productById.get(slot.productId);
      const card = createElement("button", "planogram-slot" + (!slot.stocked ? " is-empty" : ""));
      card.type = "button";
      card.draggable = Boolean(slot.stocked && product);
      card.dataset.slotId = slot.id;
      card.addEventListener("dragover", function (event) { event.preventDefault(); });
      card.addEventListener("drop", function (event) {
        event.preventDefault();
        event.stopPropagation();
        const payload = event.dataTransfer.getData("application/json");
        if (!payload) return;
        callbacks.onMove(JSON.parse(payload), display.name, shelf.name, slot.id);
      });
      card.setAttribute("aria-label", product
        ? displayProductName(product) + (slot.stocked ? "" : " empty space")
        : "Unassigned shelf space");

      if (slot.stocked && product) {
        const pack = createElement("span", "planogram-package");
        pack.setAttribute("aria-hidden", "true");
        const brand = createElement("span", "planogram-brand", product.brand || "Product");
        const name = createElement("span", "planogram-product-name", displayProductName(product));
        const modelHost = createElement("span", "planogram-model-host");
        pack.append(brand, name, modelHost);
        card.append(pack);
        card.addEventListener("click", function () {
          const previous = root.querySelector(".planogram-slot.is-selected");
          if (previous) previous.classList.remove("is-selected");
          card.classList.add("is-selected");
        });
        modelSlots.push({ host: modelHost, pack: pack, product: product });
        card.addEventListener("dragstart", function (event) {
          event.dataTransfer.setData("application/json", JSON.stringify({
            display: display.name,
            shelf: shelf.name,
            slotId: slot.id
          }));
          event.dataTransfer.effectAllowed = "move";
        });
      } else {
        card.append(
          createElement("span", "planogram-empty-mark", "+"),
          createElement("span", "planogram-product-name", product ? displayProductName(product) : "Empty space")
        );
        card.addEventListener("click", function () {
          callbacks.onAddAt(display.name, shelf.name, index);
        });
      }
      lane.append(card);
      const insertion = createElement("button", "planogram-insertion");
      insertion.type = "button";
      insertion.dataset.index = String(index + 1);
      insertion.setAttribute("aria-label", "Add product to shelf");
      insertion.addEventListener("click", function () {
        callbacks.onAddAt(display.name, shelf.name, index + 1);
      });
      lane.append(insertion);
    });

    row.append(heading, lane);
    shelvesPanel.append(row);
  });

  root.append(
    createElement("p", "planogram-hint", "Drag products to rearrange shelves or fill empty spaces."),
    shelvesPanel
  );
  modelSlots.forEach(function (item) {
    appendProductModel(item.host, item.product.id, displayProductName(item.product), callbacks.getModelAsset, {
      className: "planogram-model",
      onError: callbacks.onError
    }).then(function (loaded) {
      if (loaded) item.pack.classList.add("has-model");
    });
  });
}

export function movePlanogramSlot(planogram, source, targetDisplayName, targetShelfName, targetSlotId) {
  const sourceDisplay = planogram.displays.find(function (item) { return item.name === source.display; });
  const sourceShelf = sourceDisplay && sourceDisplay.shelves.find(function (item) { return item.name === source.shelf; });
  if (!sourceShelf) return false;
  const sourceIndex = sourceShelf.slots.findIndex(function (slot) { return slot.id === source.slotId; });
  if (sourceIndex < 0) return false;
  const targetDisplay = planogram.displays.find(function (item) { return item.name === targetDisplayName; });
  const targetShelf = targetDisplay && targetDisplay.shelves.find(function (item) { return item.name === targetShelfName; });
  if (!targetShelf) return false;
  const sourceSlot = sourceShelf.slots[sourceIndex];
  if (targetSlotId) {
    const targetSlot = targetShelf.slots.find(function (slot) { return slot.id === targetSlotId; });
    if (!targetSlot || targetSlot === sourceSlot) return false;
    const productId = sourceSlot.productId;
    const stocked = sourceSlot.stocked;
    sourceSlot.productId = targetSlot.productId;
    sourceSlot.stocked = targetSlot.stocked;
    targetSlot.productId = productId;
    targetSlot.stocked = stocked;
    return true;
  }
  sourceShelf.slots.splice(sourceIndex, 1);
  targetShelf.slots.push(sourceSlot);
  return true;
}

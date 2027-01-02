import { interpretScan, lookupProduct, lookupSourceNames, isValidGtin } from "./scan-interpreter.js";
import { Scanner } from "./scanner.js";
import {
  canonicalName, locationNames, renderCountList, renderPickingList, renderProductList, renderStockingList
} from "./product-list.js";
import { renderScanList } from "./scan-list.js";

const SCANS_KEY = "scantastic.scans.v1";
const PRODUCTS_KEY = "scantastic.products.v1";
const SETTINGS_KEY = "scantastic.settings.v1";
const layout = document.getElementById("layout");
const status = document.getElementById("scanner-status");
const scanRoot = document.getElementById("scan-items");
const viewSelect = document.getElementById("list-mode");
const orderSelect = document.getElementById("product-order");
const countLocationSelect = document.getElementById("count-location");
const unitAdjustmentButton = document.getElementById("unit-adjust-mode");
const pickOrderSelect = document.getElementById("pick-order");
const menu = document.getElementById("list-menu");
const menuButton = document.getElementById("list-menu-button");
const importFile = document.getElementById("import-file");

let products = readArray(PRODUCTS_KEY, isProduct).map(normalizeProduct);
let scans = readArray(SCANS_KEY, isScan).map(normalizeScan);
let settings = loadSettings();
let activeView = "scans";
let productOrder = localStorage.getItem("scantastic.product-order.v1") || "first-scan";
let countLocation = localStorage.getItem("scantastic.count-location.v1") || "";
let adjustmentMode = "add";
let pickOrder = localStorage.getItem("scantastic.pick-order.v1") || "most-empty";
if (!["first-scan", "alphabetical", "shelf-position"].includes(productOrder)) productOrder = "first-scan";
if (pickOrder !== "most-empty" && pickOrder !== "alphabetical") pickOrder = "most-empty";
let lastAcceptedAt = 0;
let lastAcceptedCode = "";
let lastOperationalScanProductId = "";
let highlightedProductId = "";
let audioContext;
const pendingLookups = new Set();

migrateLegacyScans();

const scanner = new Scanner({
  scanner: document.getElementById("scanner"),
  finder: document.getElementById("viewfinder"),
  video: document.getElementById("camera-video"),
  imagePreview: document.getElementById("image-preview"),
  scanRegion: document.getElementById("scan-region"),
  status: status,
  cameraSelect: document.getElementById("camera-select"),
  controls: document.getElementById("scanner-controls"),
  torchButton: document.getElementById("torch-button"),
  optionsButton: document.getElementById("scanner-options"),
  imageButton: document.getElementById("image-scan-button"),
  imageInput: document.getElementById("image-file"),
  hideButton: document.getElementById("hide-scanner"),
  restoreButton: document.getElementById("restore-scanner"),
  getSettings: function () { return settings; },
  onSettingsChanged: function (value) {
    settings = value;
    persistSettings();
    updateLayout();
  },
  onScan: acceptScan,
  onError: showError
});

viewSelect.value = activeView;
orderSelect.value = productOrder;
pickOrderSelect.value = pickOrder;
render();
updateLayout();
if (!settings.hidden) scanner.start(settings.cameraId || undefined);

function readArray(key, predicate) {
  try {
    const data = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(data) ? data.filter(predicate) : [];
  } catch (error) {
    console.error("Could not read " + key + ":", error);
    return [];
  }
}

function loadSettings() {
  try {
    const value = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
    const portraitPhone = window.innerWidth <= 720 && window.innerHeight > window.innerWidth;
    const oldLayout = value.layoutVersion !== 2;
    const width = portraitPhone && (oldLayout || !Number(value.width)) ? maxScannerWidth() : (Number(value.width) || 320);
    return {
      hidden: value.hidden === true,
      width: clamp(width, 200, maxScannerWidth()),
      height: clamp(Number(value.height) || 270, 160, Math.min(window.innerHeight * .75, 760)),
      cameraId: typeof value.cameraId === "string" ? value.cameraId : "",
      scanWidth: clamp(Number(value.scanWidth) || 72, 30, 92),
      scanHeight: clamp(Number(value.scanHeight) || 58, 30, 92),
      layoutVersion: 2
    };
  } catch (error) {
    console.error("Could not read scanner settings:", error);
    return {
      hidden: false,
      width: window.innerWidth <= 720 && window.innerHeight > window.innerWidth ? maxScannerWidth() : 320,
      height: 270,
      cameraId: "",
      scanWidth: 72,
      scanHeight: 58,
      layoutVersion: 2
    };
  }
}

function persistScans() {
  try { localStorage.setItem(SCANS_KEY, JSON.stringify(scans)); }
  catch (error) { showError(error); }
}

function persistProducts() {
  try { localStorage.setItem(PRODUCTS_KEY, JSON.stringify(products)); }
  catch (error) { showError(error); }
}

function persistSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); }
  catch (error) { showError(error); }
}

function isProduct(value) {
  return value && typeof value === "object" && typeof value.id === "string" &&
    typeof value.displayName === "string" && Array.isArray(value.sources);
}

function isScan(value) {
  return value && typeof value === "object" && typeof value.code === "string" &&
    typeof value.scannedAt === "string";
}

function normalizeScan(value) {
  return Object.assign({}, value, {
    id: typeof value.id === "string" ? value.id : makeId(),
    code: value.code.trim(),
    productId: typeof value.productId === "string" ? value.productId : null,
    source: typeof value.source === "string" ? value.source : "Import",
    scannedAt: value.scannedAt,
    message: typeof value.message === "string" ? value.message : "",
    rawCode: typeof value.rawCode === "string" ? value.rawCode : value.code,
    fields: value.fields && typeof value.fields === "object" && !Array.isArray(value.fields) ? value.fields : {}
  });
}

function normalizeProduct(value) {
  const product = Object.assign({}, value);
  product.shelf = typeof value.shelf === "string" ? value.shelf.trim() : "";
  product.shelfPosition = typeof value.shelfPosition === "string" ? value.shelfPosition.trim() : "";
  let hasDisplayLocation = false;
  product.locations = (Array.isArray(value.locations) ? value.locations : [])
    .filter(function (location) {
      return location && typeof location === "object" && typeof location.name === "string" && location.name.trim();
    })
    .map(function (location) {
      const requestedDisplay = location.role === "display" || /display cooler/i.test(location.name);
      const displayLocation = requestedDisplay && !hasDisplayLocation;
      if (displayLocation) hasDisplayLocation = true;
      return {
        name: location.name.trim(),
        role: displayLocation ? "display" : "backstock",
        quantity: Number.isFinite(location.quantity) && location.quantity >= 0 ? location.quantity : null,
        capacity: displayLocation && Number.isFinite(location.capacity) && location.capacity >= 0
          ? location.capacity
          : null
      };
    });
  const pendingMoves = Array.isArray(value.movePlans) ? value.movePlans :
    value.movePlan && typeof value.movePlan === "object" ? [value.movePlan] : [];
  const display = product.locations.find(function (location) { return location.role === "display"; });
  product.movePlans = pendingMoves.reduce(function (plans, move) {
    if (!move || typeof move.sourceLocation !== "string" ||
        !Number.isInteger(move.quantity) || move.quantity < 1) return plans;
    const source = product.locations.find(function (location) {
      return location.role !== "display" &&
        location.name.toLocaleLowerCase() === move.sourceLocation.toLocaleLowerCase();
    });
    const backstock = product.locations.filter(function (location) { return location.role !== "display"; });
    if (!source || !display || (move.backToBackstock === true && !backstock.length) ||
        plans.some(function (item) { return item.sourceLocation === source.name; })) return plans;
    plans.push({
      sourceLocation: source.name,
      quantity: move.quantity,
      backToBackstock: move.backToBackstock === true
    });
    return plans;
  }, []);
  delete product.movePlan;
  delete product.inStocking;
  delete product.dateTracked;
  return product;
}

function migrateLegacyScans() {
  let changed = false;
  scans.forEach(function (scan, index) {
    const old = scan;
    if (!old.productId && !old.name && !old.details && !old.lookupError) return;
    const id = typeof old.productId === "string" ? old.productId : old.code;
    let product = products.find(function (item) { return item.id === id; });
    if (!product) {
      const details = old.details && typeof old.details === "object" ? old.details : {};
      product = {
        id: id,
        brand: String(details.Brand || ""),
        variety: old.name && old.name !== old.code ? old.name : "",
        size: String(details.Quantity || ""),
        displayName: old.name && old.name !== old.code ? old.name : "",
        sources: Object.keys(details).length ? [{
          name: "Previous lookup",
          status: /not found/i.test(String(details.Lookup || "")) ? "not-found" : "available",
          retrievedAt: old.scannedAt,
          message: String(details.Lookup || ""),
          data: details
        }] : []
      };
      products.push(product);
    }
    scans[index] = Object.assign({}, old, { productId: id });
    changed = true;
  });
  if (changed) {
    persistProducts();
    persistScans();
  }
}

function makeId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function maxScannerWidth() {
  return Math.max(200, Math.min(760, window.innerWidth - (window.innerWidth <= 720 ? 24 : 60)));
}

function updateLayout() {
  const landscapeLayout = window.matchMedia("(min-width: 600px) and (orientation: landscape)").matches;
  const requiredWidth = Math.min(settings.width, maxScannerWidth()) + 340 + 20 + 40;
  layout.classList.toggle("stacked", landscapeLayout && !settings.hidden && window.innerWidth < requiredWidth);
  layout.classList.toggle("scanner-hidden", settings.hidden);
}

function render() {
  document.getElementById("list-title").textContent = activeView === "scans" ? "Scans" :
    activeView === "products" ? "Products" :
      activeView === "counting" ? "Counting" :
        activeView === "picking" ? "Picking" : "Stocking";
  orderSelect.hidden = activeView !== "products";
  const operationalView = ["counting", "picking", "stocking"].includes(activeView);
  unitAdjustmentButton.hidden = !operationalView;
  unitAdjustmentButton.textContent = adjustmentMode === "add" ? "Add Unit" : "Subtract Unit";
  unitAdjustmentButton.setAttribute("aria-pressed", String(adjustmentMode === "subtract"));
  const locations = locationNames(products);
  if (!locations.some(function (name) { return name.toLocaleLowerCase() === countLocation.toLocaleLowerCase(); })) {
    countLocation = locations[0] || "";
  }
  countLocationSelect.replaceChildren();
  locations.forEach(function (name) {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    countLocationSelect.append(option);
  });
  countLocationSelect.value = countLocation;
  countLocationSelect.disabled = locations.length === 0;
  countLocationSelect.hidden = activeView !== "counting";
  pickOrderSelect.hidden = activeView !== "picking";
  if (activeView === "scans") {
    renderScanList(scanRoot, scans, products, saveProduct, deleteScan);
  } else if (activeView === "products") {
    renderProductList(scanRoot, products, scans, productOrder, saveProduct);
  } else if (activeView === "counting") {
    renderCountList(scanRoot, products, countLocation, adjustmentMode, adjustStock);
  } else if (activeView === "picking") {
    renderPickingList(scanRoot, products, pickOrder, adjustmentMode, adjustPick);
  } else {
    renderStockingList(scanRoot, products, adjustmentMode, adjustMove, toggleMoveDirection, confirmMove, removeMove);
  }
  if (highlightedProductId) highlightProduct(highlightedProductId, false);
}

function saveProduct(product, values) {
  const uniqueNames = values.backstockLocations.filter(function (name, index, names) {
    return names.findIndex(function (candidate) {
      return candidate.toLocaleLowerCase() === name.toLocaleLowerCase();
    }) === index && name.toLocaleLowerCase() !== values.displayLocation.toLocaleLowerCase();
  });
  const oldLocations = product.locations || [];
  const display = values.displayLocation ? oldLocations.find(function (location) {
    return location.role === "display";
  }) : null;
  const locations = values.displayLocation ? [{
    name: values.displayLocation,
    role: "display",
    quantity: display ? display.quantity : null,
    capacity: values.displayCapacity
  }] : [];
  uniqueNames.forEach(function (name) {
    const existing = oldLocations.find(function (location) {
      return location.role !== "display" && location.name.toLocaleLowerCase() === name.toLocaleLowerCase();
    });
    locations.push(existing || {
      name: name,
      role: "backstock",
      quantity: null,
      capacity: null
    });
  });
  const nextCanonicalName = canonicalName(values);
  const displayNameIsDerived = product.displayNameManual === false || !product.displayName ||
    product.displayName === canonicalName(product);
  const displayName = !values.displayName || (displayNameIsDerived && values.displayName === product.displayName)
    ? nextCanonicalName
    : values.displayName;
  const productValues = Object.assign({}, values, {
    displayName: displayName,
    displayNameManual: Boolean(displayName && displayName !== nextCanonicalName)
  });
  delete productValues.displayLocation;
  delete productValues.displayCapacity;
  delete productValues.backstockLocations;
  Object.assign(product, productValues, { locations: locations });
  const hasDisplay = locations.some(function (location) { return location.role === "display"; });
  const hasBackstock = locations.some(function (location) { return location.role !== "display"; });
  product.movePlans = (product.movePlans || []).filter(function (move) {
    return hasDisplay && hasBackstock && locations.some(function (location) {
      return location.role !== "display" &&
        location.name.toLocaleLowerCase() === move.sourceLocation.toLocaleLowerCase();
    });
  });
  delete product.dateTracked;
  persistProducts();
  render();
}

function adjustStock(product, locationIndex, mode) {
  const location = product.locations && product.locations[locationIndex];
  if (!location) return;
  const current = Number.isFinite(location.quantity) ? location.quantity : 0;
  location.quantity = Math.max(0, current + (mode === "add" ? 1 : -1));
  persistProducts();
  render();
  highlightProduct(product.id);
}

function adjustPick(product, sourceName, mode) {
  const source = (product.locations || []).find(function (location) {
    return location.role !== "display" && location.name === sourceName;
  });
  if (!source || !(product.locations || []).some(function (location) { return location.role === "display"; })) return;
  product.movePlans = product.movePlans || [];
  let plan = product.movePlans.find(function (move) { return move.sourceLocation === sourceName; });
  if (!plan && mode === "subtract") return;
  if (!plan) {
    plan = { sourceLocation: sourceName, quantity: 0, backToBackstock: false };
    product.movePlans.push(plan);
  }
  plan.quantity = Math.max(0, plan.quantity + (mode === "add" ? 1 : -1));
  if (plan.quantity === 0) {
    product.movePlans = product.movePlans.filter(function (move) { return move !== plan; });
  }
  persistProducts();
  render();
  highlightProduct(product.id);
}

function adjustMove(product, sourceName, mode) {
  adjustPick(product, sourceName, mode);
}

function toggleMoveDirection(product, sourceName) {
  const plan = (product.movePlans || []).find(function (move) { return move.sourceLocation === sourceName; });
  if (!plan || !(product.locations || []).some(function (location) {
    return location.role !== "display";
  })) return;
  plan.backToBackstock = !plan.backToBackstock;
  persistProducts();
  render();
  highlightProduct(product.id);
}

function confirmMove(product, sourceName) {
  const plan = (product.movePlans || []).find(function (move) { return move.sourceLocation === sourceName; });
  const display = (product.locations || []).find(function (location) { return location.role === "display"; });
  const backstock = (product.locations || []).filter(function (location) { return location.role !== "display"; })
    .sort(function (left, right) { return left.name.localeCompare(right.name, undefined, { sensitivity: "base" }); });
  if (!plan || !display) return;
  const source = plan.backToBackstock
    ? display
    : backstock.find(function (location) { return location.name === plan.sourceLocation; });
  const destination = plan.backToBackstock ? backstock[0] : display;
  const quantity = plan.quantity;
  if (!source || !destination || source === destination || !Number.isInteger(quantity) || quantity < 1 ||
      (Number.isFinite(source.quantity) && quantity > source.quantity) ||
      (destination.role === "display" && Number.isFinite(destination.capacity) &&
        Number.isFinite(destination.quantity) && quantity > destination.capacity - destination.quantity)) {
    showError(new Error("Move must fit the known source count and destination capacity"));
    return;
  }
  if (Number.isFinite(source.quantity)) source.quantity -= quantity;
  if (Number.isFinite(destination.quantity)) destination.quantity += quantity;
  product.movePlans = product.movePlans.filter(function (move) { return move !== plan; });
  persistProducts();
  render();
}

function removeMove(product, sourceName) {
  product.movePlans = (product.movePlans || []).filter(function (move) {
    return move.sourceLocation !== sourceName;
  });
  persistProducts();
  render();
}

function clearCounts() {
  if (!window.confirm("Clear all location counts? Locations, display capacities, and picked moves will be kept.")) return;
  products.forEach(function (product) {
    (product.locations || []).forEach(function (location) { location.quantity = null; });
  });
  persistProducts();
  render();
}

function deleteScan(id) {
  scans = scans.filter(function (scan) { return scan.id !== id; });
  persistScans();
  render();
}

async function acceptScan(rawValue, source) {
  const interpreted = interpretScan(rawValue);
  const code = interpreted.lookupCode || interpreted.rawCode;
  const now = Date.now();
  const operationalView = ["counting", "picking", "stocking"].includes(activeView);
  if (now - lastAcceptedAt < 1300 ||
      (!operationalView && code === lastAcceptedCode && now - lastAcceptedAt < 2500)) return;
  lastAcceptedAt = now;
  lastAcceptedCode = code;
  const validCode = interpreted.lookupCode && isValidGtin(interpreted.lookupCode);
  let product = validCode ? products.find(function (item) { return item.id === interpreted.lookupCode; }) : null;
  let createdProduct = false;
  if (validCode && !product) {
    product = {
      id: interpreted.lookupCode,
      brand: "",
      variety: "",
      size: "",
      displayName: "",
      shelf: "",
      shelfPosition: "",
      sources: [],
      locations: []
    };
    products.push(product);
    createdProduct = true;
  }
  const scan = {
    id: makeId(),
    code: code,
    rawCode: interpreted.rawCode,
    fields: interpreted.fields,
    productId: product ? product.id : null,
    source: source,
    scannedAt: new Date().toISOString(),
    message: validCode ? "" : "No valid GTIN found"
  };
  if (product) {
    const notFound = product.sources.find(function (item) { return item.status === "not-found"; });
    if (notFound) scan.message = notFound.message || "Not found";
  }
  scans.unshift(scan);
  persistProducts();
  persistScans();
  render();
  if (product && ["counting", "picking", "stocking"].includes(activeView)) {
    const repeated = lastOperationalScanProductId === product.id;
    lastOperationalScanProductId = product.id;
    if (!repeated) {
      highlightProduct(product.id);
    } else if (activeView === "counting") {
      const locationIndex = (product.locations || []).findIndex(function (location) {
        return location.name.toLocaleLowerCase() === countLocation.toLocaleLowerCase();
      });
      if (locationIndex >= 0) adjustStock(product, locationIndex, adjustmentMode);
      else highlightProduct(product.id);
    } else if (activeView === "picking") {
      const source = (product.locations || []).filter(function (location) { return location.role !== "display"; })
        .sort(function (left, right) {
          return left.name.localeCompare(right.name, undefined, { sensitivity: "base" });
        })[0];
      if (source) adjustPick(product, source.name, adjustmentMode);
    } else {
      highlightProduct(product.id);
    }
  }
  playScanBeep().catch(showError);
  if (!product || pendingLookups.has(product.id)) return;
  const priorSources = product.sources.slice();
  const attemptedNames = priorSources.map(function (item) { return item.name; });
  const pendingNames = lookupSourceNames(product.id).filter(function (name) {
    return !attemptedNames.includes(name);
  });
  if (!pendingNames.length) return;
  pendingLookups.add(product.id);
  product.sources = priorSources.concat(pendingNames.map(function (name) {
    return {
      name: name,
      status: "pending",
      retrievedAt: new Date().toISOString(),
      message: "Lookup in progress",
      data: {}
    };
  }));
  persistProducts();
  try {
    const result = await lookupProduct(product.id, undefined, attemptedNames);
    product.sources = priorSources.concat(result.sources);
    Object.assign(product, result.product);
    if (createdProduct) {
      const name = canonicalName(product);
      product.displayName = name || product.displayName || product.id;
      product.displayNameManual = false;
    }
    const notFound = result.sources.find(function (item) { return item.status === "not-found"; });
    if (notFound) scan.message = notFound.message;
    else if (!product.displayName) {
      const errors = result.sources.filter(function (item) { return item.status === "error"; });
      if (errors.length) scan.message = errors.map(function (item) { return item.message; }).join("; ");
    }
    persistProducts();
    persistScans();
    render();
    if (["counting", "picking", "stocking"].includes(activeView)) highlightProduct(product.id);
  } catch (error) {
    const message = (error && error.name ? error.name + ": " : "") +
      (error && error.message ? error.message : String(error));
    product.sources = product.sources.map(function (item) {
      return pendingNames.includes(item.name) && item.status === "pending"
        ? Object.assign({}, item, { status: "error", retrievedAt: new Date().toISOString(), message: message })
        : item;
    });
    scan.message = message;
    showError(error);
    persistProducts();
    persistScans();
    render();
  } finally {
    pendingLookups.delete(product.id);
  }
}

function highlightProduct(id, scroll) {
  const previous = Array.from(scanRoot.children).find(function (element) {
    return element.dataset.productId === highlightedProductId;
  });
  if (previous) previous.classList.remove("is-highlighted");
  const target = Array.from(scanRoot.children).find(function (element) {
    return element.dataset.productId === id;
  });
  if (!target) return;
  highlightedProductId = id;
  target.classList.add("is-highlighted");
  if (scroll === false) return;
  target.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
  const control = target.matches("button") ? target : target.querySelector("button");
  if (control) control.focus({ preventScroll: true });
}

async function playScanBeep() {
  const AudioContextType = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextType) return;
  if (!audioContext) audioContext = new AudioContextType();
  if (audioContext.state === "suspended") await audioContext.resume();
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.frequency.value = 880;
  gain.gain.setValueAtTime(0.0001, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.12, audioContext.currentTime + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.12);
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start();
  oscillator.stop(audioContext.currentTime + 0.13);
}

function showError(error) {
  const name = error && typeof error.name === "string" ? error.name : "Error";
  const message = error && typeof error.message === "string" ? error.message : String(error);
  status.textContent = name + ": " + message;
}

function closeMenu() {
  menu.hidden = true;
  menuButton.setAttribute("aria-expanded", "false");
}

viewSelect.addEventListener("change", function () {
  activeView = viewSelect.value;
  lastOperationalScanProductId = "";
  render();
});
orderSelect.addEventListener("change", function () {
  productOrder = orderSelect.value;
  try { localStorage.setItem("scantastic.product-order.v1", productOrder); }
  catch (error) { showError(error); }
  render();
});
countLocationSelect.addEventListener("change", function () {
  countLocation = countLocationSelect.value;
  lastOperationalScanProductId = "";
  try { localStorage.setItem("scantastic.count-location.v1", countLocation); }
  catch (error) { showError(error); }
  render();
});
unitAdjustmentButton.addEventListener("click", function () {
  adjustmentMode = adjustmentMode === "add" ? "subtract" : "add";
  render();
});
document.getElementById("clear-counts").addEventListener("click", function () {
  closeMenu();
  clearCounts();
});
pickOrderSelect.addEventListener("change", function () {
  pickOrder = pickOrderSelect.value;
  try { localStorage.setItem("scantastic.pick-order.v1", pickOrder); }
  catch (error) { showError(error); }
  render();
});
menuButton.addEventListener("click", function () {
  menu.hidden = !menu.hidden;
  menuButton.setAttribute("aria-expanded", String(!menu.hidden));
});
document.getElementById("export-json").addEventListener("click", function () {
  const blob = new Blob([JSON.stringify({ version: 2, products: products, scans: scans }, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "scantastic-export.json";
  link.click();
  URL.revokeObjectURL(link.href);
  closeMenu();
});
document.getElementById("import-button").addEventListener("click", function () {
  closeMenu();
  importFile.click();
});
importFile.addEventListener("change", async function () {
  const file = importFile.files && importFile.files[0];
  importFile.value = "";
  if (!file) return;
  try {
    const imported = JSON.parse(await file.text());
    const incomingProducts = Array.isArray(imported) ? [] : (imported.products || []);
    const incomingScans = Array.isArray(imported) ? imported : imported.scans;
    if (!Array.isArray(incomingProducts) || !Array.isArray(incomingScans)) {
      throw new TypeError("Import file must contain product and scan arrays");
    }
    incomingProducts.filter(isProduct).map(normalizeProduct).forEach(function (product) {
      const existing = products.find(function (item) { return item.id === product.id; });
      if (existing) Object.assign(existing, product);
      else products.push(product);
    });
    incomingScans.filter(isScan).map(normalizeScan).forEach(function (scan) {
      if (!scans.some(function (existing) { return existing.id === scan.id; })) scans.push(scan);
    });
    scans.sort(function (a, b) { return Date.parse(b.scannedAt) - Date.parse(a.scannedAt); });
    migrateLegacyScans();
    persistProducts();
    persistScans();
    render();
  } catch (error) {
    showError(error);
  }
});
document.getElementById("clear-scans").addEventListener("click", function () {
  closeMenu();
  if (!window.confirm("Clear all scans? Products will be kept.")) return;
  scans = [];
  persistScans();
  render();
});
document.getElementById("clear-products").addEventListener("click", function () {
  closeMenu();
  if (!window.confirm("Clear all products? Scan events will be kept.")) return;
  products = [];
  scans = scans.map(function (scan) { return Object.assign({}, scan, { productId: null }); });
  persistProducts();
  persistScans();
  render();
});
document.addEventListener("pointerdown", function () {
  const AudioContextType = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextType) return;
  if (!audioContext) audioContext = new AudioContextType();
  if (audioContext.state === "suspended") audioContext.resume().catch(showError);
}, { once: true });
window.addEventListener("resize", updateLayout);
document.addEventListener("click", function (event) {
  if (!menu.contains(event.target) && !menuButton.contains(event.target)) closeMenu();
});

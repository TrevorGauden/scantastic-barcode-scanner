import { interpretScan, lookupProduct, isValidGtin } from "./scan-interpreter.js";
import { Scanner } from "./scanner.js";
import { canonicalName, renderProductList } from "./product-list.js";
import { renderScanList } from "./scan-list.js";

const SCANS_KEY = "scantastic.scans.v1";
const PRODUCTS_KEY = "scantastic.products.v1";
const SETTINGS_KEY = "scantastic.settings.v1";
const layout = document.getElementById("layout");
const status = document.getElementById("scanner-status");
const scanRoot = document.getElementById("scan-items");
const viewSelect = document.getElementById("list-mode");
const orderSelect = document.getElementById("product-order");
const menu = document.getElementById("list-menu");
const menuButton = document.getElementById("list-menu-button");
const importFile = document.getElementById("import-file");

let products = readArray(PRODUCTS_KEY, isProduct);
let scans = readArray(SCANS_KEY, isScan).map(normalizeScan);
let settings = loadSettings();
let activeView = "scans";
let productOrder = localStorage.getItem("scantastic.product-order.v1") || "first-scan";
let lastAcceptedAt = 0;
let lastAcceptedCode = "";
let audioContext;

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
  document.getElementById("list-title").textContent = activeView === "scans" ? "Scans" : "Products";
  orderSelect.hidden = activeView !== "products";
  if (activeView === "scans") {
    renderScanList(scanRoot, scans, products, saveProduct, deleteScan);
  } else {
    renderProductList(scanRoot, products, scans, productOrder, saveProduct);
  }
}

function saveProduct(product, values) {
  Object.assign(product, values);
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
  if (now - lastAcceptedAt < 1300 || (code === lastAcceptedCode && now - lastAcceptedAt < 2500)) return;
  lastAcceptedAt = now;
  lastAcceptedCode = code;
  const validCode = interpreted.lookupCode && isValidGtin(interpreted.lookupCode);
  let product = validCode ? products.find(function (item) { return item.id === interpreted.lookupCode; }) : null;
  if (validCode && !product) {
    product = { id: interpreted.lookupCode, brand: "", variety: "", size: "", displayName: "", sources: [] };
    products.push(product);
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
  if (product && product.sources.length && product.sources.every(function (item) { return item.status !== "error"; })) {
    const notFound = product.sources.find(function (item) { return item.status === "not-found"; });
    if (notFound) scan.message = notFound.message || "Not found";
  }
  scans.unshift(scan);
  persistProducts();
  persistScans();
  render();
  playScanBeep().catch(showError);
  if (!product || (product.sources.length && product.sources.every(function (item) { return item.status !== "error"; }))) return;
  const result = await lookupProduct(product.id);
  product.sources = result.sources;
  Object.assign(product, result.product);
  const notFound = result.sources.find(function (item) { return item.name === "Open Food Facts" && item.status === "not-found"; });
  if (notFound) scan.message = notFound.message;
  else if (!product.displayName) {
    const errors = result.sources.filter(function (item) { return item.status === "error"; });
    if (errors.length) scan.message = errors.map(function (item) { return item.message; }).join("; ");
  }
  persistProducts();
  persistScans();
  render();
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
  render();
});
orderSelect.addEventListener("change", function () {
  productOrder = orderSelect.value;
  try { localStorage.setItem("scantastic.product-order.v1", productOrder); }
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
    incomingProducts.filter(isProduct).forEach(function (product) {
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

let modelViewerPromise;

function ensureModelViewer() {
  if (window.customElements && customElements.get("model-viewer")) return Promise.resolve();
  if (modelViewerPromise) return modelViewerPromise;
  modelViewerPromise = new Promise(function (resolve, reject) {
    const script = document.createElement("script");
    script.type = "module";
    script.src = "https://ajax.googleapis.com/ajax/libs/model-viewer/4.0.0/model-viewer.min.js";
    script.onload = function () {
      if (customElements.get("model-viewer")) resolve();
      else reject(new Error("The 3D model viewer did not initialize"));
    };
    script.onerror = function () { reject(new Error("Could not load the 3D model viewer")); };
    document.head.append(script);
  }).catch(function (error) {
    modelViewerPromise = null;
    throw error;
  });
  return modelViewerPromise;
}

export function clearModelViewers(root) {
  root.querySelectorAll("model-viewer[data-model-object-url]").forEach(function (viewer) {
    URL.revokeObjectURL(viewer.dataset.modelObjectUrl);
  });
}

export async function appendProductModel(host, productId, label, getModelAsset, options) {
  const settings = options || {};
  try {
    const asset = await getModelAsset(productId);
    if (!asset || !host.isConnected) return false;
    await ensureModelViewer();
    if (!host.isConnected) return false;

    const viewer = document.createElement("model-viewer");
    viewer.className = settings.className || "";
    viewer.setAttribute("alt", label + " 3D model");
    viewer.setAttribute("interaction-prompt", "none");
    viewer.setAttribute("loading", "lazy");
    if (settings.cameraControls) viewer.setAttribute("camera-controls", "");
    const objectUrl = URL.createObjectURL(asset.blob);
    viewer.dataset.modelObjectUrl = objectUrl;
    viewer.addEventListener("error", function () {
      if (typeof settings.onError === "function") {
        settings.onError(new Error("Could not display the 3D model for " + label));
      }
    }, { once: true });
    viewer.src = objectUrl;
    host.append(viewer);
    return true;
  } catch (error) {
    if (typeof settings.onError === "function") settings.onError(error);
    return false;
  }
}

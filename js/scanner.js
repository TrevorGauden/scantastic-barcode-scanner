export class Scanner {
  constructor(options) {
    this.scanner = options.scanner;
    this.finder = options.finder;
    this.video = options.video;
    this.imagePreview = options.imagePreview;
    this.scanRegion = options.scanRegion;
    this.status = options.status;
    this.cameraSelect = options.cameraSelect;
    this.controls = options.controls;
    this.torchButton = options.torchButton;
    this.optionsButton = options.optionsButton;
    this.imageButton = options.imageButton;
    this.imageInput = options.imageInput;
    this.hideButton = options.hideButton;
    this.restoreButton = options.restoreButton;
    this.getSettings = options.getSettings;
    this.onSettingsChanged = options.onSettingsChanged;
    this.onScan = options.onScan;
    this.onError = options.onError;
    this.lastCameraCode = "";
    this.lastCameraDetectedAt = 0;
    this.stream = null;
    this.engine = null;
    this.fallbackActive = false;
    this.startPromise = null;
    this.generation = 0;
    this.nativeLoop = false;
    this.torchOn = false;
    this.optionsOpen = false;
    this.imagePreviewVisible = false;
    this.imageObjectUrl = "";
    this.scanCanvas = document.createElement("canvas");
    this.applySettings();
    this.attachEvents();
    this.resizeObserver = new ResizeObserver(() => this.rememberDimensions());
    this.resizeObserver.observe(this.scanner);
  }

  settings() {
    return this.getSettings();
  }

  acceptCameraScan(rawValue) {
    const code = String(rawValue);
    const now = Date.now();
    if (code === this.lastCameraCode && now - this.lastCameraDetectedAt < 1300) {
      this.lastCameraDetectedAt = now;
      return;
    }
    this.lastCameraCode = code;
    this.lastCameraDetectedAt = now;
    this.onScan(rawValue, "Camera");
  }

  applySettings() {
    const settings = this.settings();
    this.scanner.hidden = settings.hidden;
    this.restoreButton.hidden = !settings.hidden;
    document.documentElement.style.setProperty("--scanner-width", settings.width + "px");
    document.documentElement.style.setProperty("--scanner-height", settings.height + "px");
    document.documentElement.style.setProperty("--scan-width", settings.scanWidth + "%");
    document.documentElement.style.setProperty("--scan-height", settings.scanHeight + "%");
    this.onSettingsChanged(settings);
  }

  notifySettingsChanged() {
    this.applySettings();
  }

  async start(deviceId) {
    if (this.startPromise) {
      await this.startPromise;
      if (deviceId && this.settings().cameraId === deviceId) return this.startNow(deviceId);
      return;
    }
    this.startPromise = this.startNow(deviceId).finally(() => {
      this.startPromise = null;
    });
    return this.startPromise;
  }

  async startNow(deviceId) {
    const generation = ++this.generation;
    this.status.textContent = "";
    this.finder.classList.remove("is-off");
    this.stopNativeStream();
    if (this.engine) {
      const engine = this.engine;
      this.engine = null;
      try { await engine.stop(); } catch (error) { /* Stopping an inactive fallback is harmless. */ }
      engine.clear();
      this.fallbackActive = false;
    }
    try {
      const video = deviceId
        ? { deviceId: { exact: deviceId } }
        : { facingMode: { ideal: "environment" } };
      this.stream = await navigator.mediaDevices.getUserMedia({ video: video, audio: false });
      if (generation !== this.generation) {
        this.stopNativeStream();
        return;
      }
      this.clearImagePreview();
      this.video.srcObject = this.stream;
      await this.video.play();
      await this.listCameras();
      if (window.BarcodeDetector) {
        this.nativeLoop = true;
        this.scanNativeFrames(new BarcodeDetector(), generation);
      } else {
        await this.startFallback(generation, deviceId || this.selectedDeviceId());
      }
    } catch (error) {
      this.stopNativeStream();
      if (generation === this.generation) {
        this.finder.classList.add("is-off");
        this.onError(error);
      }
    }
  }

  stopNativeStream() {
    this.nativeLoop = false;
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    this.video.srcObject = null;
    this.torchOn = false;
    this.torchButton.setAttribute("aria-pressed", "false");
    this.torchButton.hidden = true;
  }

  async stop() {
    this.generation++;
    this.stopNativeStream();
    if (!this.engine) return;
    const engine = this.engine;
    this.engine = null;
    if (this.fallbackActive) {
      try {
        await engine.stop();
      } catch (error) {
        this.onError(error);
      }
    }
    engine.clear();
    this.fallbackActive = false;
  }

  async hide() {
    this.settings().hidden = true;
    this.closeOptions();
    await this.stop();
    this.finder.classList.add("is-off");
    this.applySettings();
  }

  async show() {
    this.settings().hidden = false;
    this.applySettings();
    if (!this.imagePreviewVisible) await this.start(this.settings().cameraId || undefined);
  }

  async listCameras() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cameras = devices.filter((device) => device.kind === "videoinput");
    this.cameraSelect.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = this.imagePreviewVisible ? "Select camera" : "Camera";
    this.cameraSelect.append(placeholder);
    cameras.forEach((camera, index) => {
      const option = document.createElement("option");
      option.value = camera.deviceId;
      option.textContent = camera.label || "Camera " + (index + 1);
      this.cameraSelect.append(option);
    });
    this.cameraSelect.hidden = cameras.length === 0;
    if (!this.imagePreviewVisible) {
      const settings = this.settings();
      if (settings.cameraId && cameras.some((camera) => camera.deviceId === settings.cameraId)) {
        this.cameraSelect.value = settings.cameraId;
      } else if (this.stream && this.stream.getVideoTracks().length) {
        const activeId = this.stream.getVideoTracks()[0].getSettings().deviceId;
        if (activeId) this.cameraSelect.value = activeId;
      }
    }
    this.controls.hidden = !this.optionsOpen;
    this.torchButton.hidden = !this.supportsTorch();
    return cameras;
  }

  selectedDeviceId() {
    return this.cameraSelect.value || undefined;
  }

  supportsTorch() {
    let capabilities = {};
    if (this.stream && this.stream.getVideoTracks().length) {
      const track = this.stream.getVideoTracks()[0];
      capabilities = track.getCapabilities ? track.getCapabilities() || {} : {};
    } else if (this.engine && typeof this.engine.getRunningTrackCapabilities === "function") {
      capabilities = this.engine.getRunningTrackCapabilities() || {};
    }
    return Boolean(capabilities.torch);
  }

  getScanFrame() {
    const sourceWidth = this.video.videoWidth;
    const sourceHeight = this.video.videoHeight;
    if (!sourceWidth || !sourceHeight) return this.video;
    const videoRect = this.video.getBoundingClientRect();
    const regionRect = this.scanRegion.getBoundingClientRect();
    const scale = Math.max(videoRect.width / sourceWidth, videoRect.height / sourceHeight);
    const cropX = (sourceWidth * scale - videoRect.width) / 2;
    const cropY = (sourceHeight * scale - videoRect.height) / 2;
    const sourceX = clamp((regionRect.left - videoRect.left + cropX) / scale, 0, sourceWidth);
    const sourceY = clamp((regionRect.top - videoRect.top + cropY) / scale, 0, sourceHeight);
    const width = clamp(regionRect.width / scale, 1, sourceWidth - sourceX);
    const height = clamp(regionRect.height / scale, 1, sourceHeight - sourceY);
    this.scanCanvas.width = Math.max(1, Math.round(width));
    this.scanCanvas.height = Math.max(1, Math.round(height));
    const context = this.scanCanvas.getContext("2d");
    if (!context) throw new Error("Could not create scan canvas context");
    context.drawImage(this.video, sourceX, sourceY, width, height, 0, 0, this.scanCanvas.width, this.scanCanvas.height);
    return this.scanCanvas;
  }

  async scanNativeFrames(detector, generation) {
    if (!this.nativeLoop || generation !== this.generation || !this.stream) return;
    try {
      if (this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        const results = await detector.detect(this.getScanFrame());
        if (results.length) this.acceptCameraScan(results[0].rawValue);
      }
    } catch (error) {
      this.stopNativeStream();
      this.finder.classList.add("is-off");
      this.onError(error);
      return;
    }
    if (this.nativeLoop && generation === this.generation) {
      requestAnimationFrame(() => this.scanNativeFrames(detector, generation));
    }
  }

  async loadHtml5Qrcode() {
    if (window.Html5Qrcode) return;
    await new Promise((resolve, reject) => {
      const existing = document.querySelector("script[data-html5-qrcode]");
      if (existing) {
        existing.addEventListener("load", resolve, { once: true });
        existing.addEventListener("error", () => reject(new Error("Could not load html5-qrcode")), { once: true });
        return;
      }
      const script = document.createElement("script");
      script.src = "https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js";
      script.async = true;
      script.dataset.html5Qrcode = "true";
      script.onload = resolve;
      script.onerror = () => reject(new Error("Could not load html5-qrcode"));
      document.head.append(script);
    });
  }

  async startFallback(generation, deviceId) {
    this.stopNativeStream();
    await this.loadHtml5Qrcode();
    if (generation !== this.generation) return;
    const engine = new Html5Qrcode("html5-scanner", { verbose: false });
    this.engine = engine;
    const settings = this.settings();
    await engine.start(
      deviceId ? { deviceId: { exact: deviceId } } : { facingMode: "environment" },
      {
        fps: 10,
        qrbox: (width, height) => ({
          width: Math.floor(width * settings.scanWidth / 100),
          height: Math.floor(height * settings.scanHeight / 100)
        })
      },
      (decodedText) => this.acceptCameraScan(decodedText),
      () => {}
    );
    if (generation !== this.generation) {
      await engine.stop();
      engine.clear();
      if (this.engine === engine) this.engine = null;
      this.fallbackActive = false;
      return;
    }
    this.fallbackActive = true;
    this.controls.hidden = !this.optionsOpen;
  }

  showImagePreview(file) {
    this.clearImagePreview();
    this.imageObjectUrl = URL.createObjectURL(file);
    this.imagePreview.src = this.imageObjectUrl;
    this.imagePreview.hidden = false;
    this.imagePreviewVisible = true;
    this.cameraSelect.value = "";
  }

  clearImagePreview() {
    this.imagePreviewVisible = false;
    this.imagePreview.hidden = true;
    this.imagePreview.removeAttribute("src");
    if (this.imageObjectUrl) URL.revokeObjectURL(this.imageObjectUrl);
    this.imageObjectUrl = "";
  }

  async scanImage(file) {
    this.showImagePreview(file);
    await this.stop();
    const generation = this.generation;
    let engine;
    try {
      await this.loadHtml5Qrcode();
      engine = new Html5Qrcode("html5-scanner", { verbose: false });
      this.engine = engine;
      const decoded = await engine.scanFile(file, true);
      if (generation === this.generation) this.onScan(decoded, "File");
    } catch (error) {
      if (generation === this.generation) this.onError(error);
    } finally {
      if (engine && this.engine === engine) {
        this.engine = null;
        this.fallbackActive = false;
        try { engine.clear(); } catch (error) { this.onError(error); }
      }
    }
  }

  async openOptions() {
    this.optionsOpen = true;
    this.optionsButton.setAttribute("aria-expanded", "true");
    if (this.imagePreviewVisible) {
      try {
        await this.listCameras();
      } catch (error) {
        this.onError(error);
      }
      return;
    }
    if (!this.stream && !this.engine) {
      await this.start();
      return;
    }
    try {
      await this.listCameras();
    } catch (error) {
      this.onError(error);
    }
  }

  closeOptions() {
    this.optionsOpen = false;
    this.controls.hidden = true;
    this.optionsButton.setAttribute("aria-expanded", "false");
  }

  async toggleTorch() {
    try {
      const track = this.stream && this.stream.getVideoTracks()[0];
      if (!this.supportsTorch()) return;
      this.torchOn = !this.torchOn;
      if (track) {
        await track.applyConstraints({ advanced: [{ torch: this.torchOn }] });
      } else if (this.engine && typeof this.engine.applyVideoConstraints === "function") {
        await this.engine.applyVideoConstraints({ advanced: [{ torch: this.torchOn }] });
      }
      this.torchButton.setAttribute("aria-pressed", String(this.torchOn));
    } catch (error) {
      this.torchOn = false;
      this.onError(error);
    } finally {
      this.closeOptions();
    }
  }

  async selectCamera(deviceId) {
    if (!deviceId) return;
    this.settings().cameraId = deviceId;
    this.clearImagePreview();
    this.closeOptions();
    this.applySettings();
    await this.start(deviceId);
  }

  rememberDimensions() {
    if (this.scanner.hidden) return;
    const rect = this.scanner.getBoundingClientRect();
    if (rect.width < 200 || rect.height < 160) return;
    const settings = this.settings();
    settings.width = Math.round(rect.width);
    settings.height = Math.round(rect.height);
    document.documentElement.style.setProperty("--scanner-width", settings.width + "px");
    document.documentElement.style.setProperty("--scanner-height", settings.height + "px");
    this.onSettingsChanged(settings);
  }

  attachEvents() {
    this.optionsButton.addEventListener("click", () => {
      if (this.optionsOpen) this.closeOptions();
      else this.openOptions();
    });
    this.hideButton.addEventListener("click", () => this.hide());
    this.restoreButton.addEventListener("click", () => this.show());
    this.cameraSelect.addEventListener("change", () => this.selectCamera(this.cameraSelect.value));
    this.torchButton.addEventListener("click", () => this.toggleTorch());
    this.imageButton.addEventListener("click", () => {
      this.closeOptions();
      this.imageInput.click();
    });
    this.imageInput.addEventListener("change", (event) => {
      const file = event.target.files && event.target.files[0];
      event.target.value = "";
      if (file) this.scanImage(file);
    });

    let swipeStart = null;
    this.scanner.addEventListener("touchstart", (event) => {
      if (event.touches.length !== 1) {
        swipeStart = null;
        return;
      }
      const target = event.target;
      if (target instanceof Element &&
          target.closest(".scanner-controls, .options-button, .resize-handle, #scan-area-resize")) {
        swipeStart = null;
        return;
      }
      const touch = event.touches[0];
      swipeStart = { identifier: touch.identifier, x: touch.clientX, y: touch.clientY };
    }, { passive: true });
    this.scanner.addEventListener("touchmove", (event) => {
      if (!swipeStart || event.touches.length !== 1) return;
      const touch = event.touches[0];
      if (Math.hypot(touch.clientX - swipeStart.x, touch.clientY - swipeStart.y) >= 56) event.preventDefault();
    }, { passive: false });
    this.scanner.addEventListener("touchend", (event) => {
      if (!swipeStart) return;
      const touch = Array.from(event.changedTouches).find((item) => item.identifier === swipeStart.identifier);
      if (!touch) return;
      const distance = Math.hypot(touch.clientX - swipeStart.x, touch.clientY - swipeStart.y);
      swipeStart = null;
      if (distance >= 56) {
        event.preventDefault();
        this.hide();
      }
    }, { passive: false });
    this.scanner.addEventListener("touchcancel", () => {
      swipeStart = null;
    }, { passive: true });

    const resizeHandle = document.getElementById("resize-handle");
    let resizeStart = null;
    resizeHandle.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      event.preventDefault();
      this.scanner.classList.add("is-resizing");
      resizeHandle.setPointerCapture(event.pointerId);
      const rect = this.scanner.getBoundingClientRect();
      resizeStart = { x: event.clientX, y: event.clientY, width: rect.width, height: rect.height };
    });
    resizeHandle.addEventListener("pointermove", (event) => {
      if (!resizeStart) return;
      const settings = this.settings();
      settings.width = clamp(resizeStart.width + event.clientX - resizeStart.x, 200, maxScannerWidth());
      settings.height = clamp(resizeStart.height + event.clientY - resizeStart.y, 160, Math.min(window.innerHeight * .75, 760));
      this.applySettings();
    });
    resizeHandle.addEventListener("pointerup", () => {
      if (!resizeStart) return;
      resizeStart = null;
      this.scanner.classList.remove("is-resizing");
      this.applySettings();
    });
    resizeHandle.addEventListener("pointercancel", () => {
      resizeStart = null;
      this.scanner.classList.remove("is-resizing");
    });

    const scanAreaHandle = document.getElementById("scan-area-resize");
    let scanResizeStart = null;
    scanAreaHandle.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      event.preventDefault();
      this.finder.classList.add("is-resizing-region");
      scanAreaHandle.setPointerCapture(event.pointerId);
      const rect = this.finder.getBoundingClientRect();
      const settings = this.settings();
      scanResizeStart = {
        x: event.clientX,
        y: event.clientY,
        width: settings.scanWidth,
        height: settings.scanHeight,
        viewWidth: rect.width,
        viewHeight: rect.height
      };
    });
    scanAreaHandle.addEventListener("pointermove", (event) => {
      if (!scanResizeStart) return;
      const settings = this.settings();
      settings.scanWidth = clamp(scanResizeStart.width + (event.clientX - scanResizeStart.x) / scanResizeStart.viewWidth * 100, 30, 92);
      settings.scanHeight = clamp(scanResizeStart.height + (event.clientY - scanResizeStart.y) / scanResizeStart.viewHeight * 100, 30, 92);
      this.applySettings();
    });
    scanAreaHandle.addEventListener("pointerup", () => {
      if (!scanResizeStart) return;
      scanResizeStart = null;
      this.finder.classList.remove("is-resizing-region");
      this.applySettings();
      if (this.fallbackActive) this.start(this.selectedDeviceId());
    });
    scanAreaHandle.addEventListener("pointercancel", () => {
      scanResizeStart = null;
      this.finder.classList.remove("is-resizing-region");
      this.applySettings();
    });

    window.addEventListener("resize", () => this.onSettingsChanged(this.settings()));
    window.addEventListener("beforeunload", () => {
      this.stopNativeStream();
      if (this.engine) this.engine.stop().catch(() => {});
      if (this.imageObjectUrl) URL.revokeObjectURL(this.imageObjectUrl);
    });
  }
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function maxScannerWidth() {
  return Math.min(760, window.innerWidth - (window.innerWidth <= 720 ? 24 : 60));
}

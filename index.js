// index.js — QR Code Reader (Upload • Drop • Paste • Camera) + API fallback
(() => {
  const $ = (s) => document.querySelector(s);

  const drop = $("#drop");
  const fileInput = $("#file");
  const preview = $("#preview");
  const video = $("#video");
  const dropContent = $("#dropContent");

  const openBtn = $("#openBtn");
  const cameraBtn = $("#cameraBtn");
  const stopCamBtn = $("#stopCamBtn");
  const resetBtn = $("#resetBtn");

  const out = $("#out");
  const copyBtn = $("#copyBtn");
  const openLinkBtn = $("#openLinkBtn");

  const statusText = $("#statusText");
  const statusPill = $("#statusPill");

  const supportTag = $("#supportTag");
  const sourceTag = $("#sourceTag");
  const typeTag = $("#typeTag");
  const lenTag = $("#lenTag");

  const toastEl = $("#toast");

  let stream = null;
  let scanning = false;

  // Keep preview URL alive until replaced/reset (fixes broken preview)
  let lastObjectUrl = null;

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => toastEl.classList.remove("show"), 1200);
  }

  function setStatus(kind, text) {
    statusText.textContent = text;

    const color =
      kind === "ok"
        ? "rgba(34,197,94,.35)"
        : kind === "warn"
        ? "rgba(245,158,11,.35)"
        : kind === "bad"
        ? "rgba(239,68,68,.35)"
        : "rgba(255,255,255,.12)";

    statusPill.style.borderColor = color;
  }

  function setTag(el, kind, html) {
    el.classList.remove("ok", "warn", "bad");
    if (kind) el.classList.add(kind);
    el.innerHTML = html;
  }

  function isLikelyUrl(s) {
    if (!s) return false;
    const t = s.trim();
    try {
      const u = new URL(t);
      return u.protocol === "http:" || u.protocol === "https:";
    } catch {
      return /^(https?:\/\/|www\.)/i.test(t);
    }
  }

  function normalizeUrl(s) {
    const t = (s || "").trim();
    if (/^https?:\/\//i.test(t)) return t;
    if (/^www\./i.test(t)) return "https://" + t;
    return t;
  }

  function renderOutput(text, source) {
    const value = (text || "").trim();
    out.value = value;

    sourceTag.innerHTML = `<i class="fa-solid fa-image"></i><span>Source: ${source}</span>`;
    lenTag.innerHTML = `<i class="fa-solid fa-align-left"></i><span>Length: ${value.length}</span>`;

    if (!value) {
      setTag(typeTag, "bad", `<i class="fa-solid fa-tag"></i><span>Type: —</span>`);
      openLinkBtn.disabled = true;
      return;
    }

    if (isLikelyUrl(value)) {
      setTag(typeTag, "ok", `<i class="fa-solid fa-tag"></i><span>Type: URL</span>`);
      openLinkBtn.disabled = false;
    } else {
      setTag(typeTag, "warn", `<i class="fa-solid fa-tag"></i><span>Type: Text</span>`);
      openLinkBtn.disabled = true;
    }
  }

  function showPreview(src) {
    preview.src = src;
    preview.style.display = "block";
    video.style.display = "none";
    dropContent.style.display = "none";
  }

  function hidePreview() {
    preview.removeAttribute("src");
    preview.style.display = "none";
    if (video.style.display !== "block") dropContent.style.display = "grid";
  }

  function showVideo() {
    video.style.display = "block";
    preview.style.display = "none";
    dropContent.style.display = "none";
  }

  function hideVideo() {
    video.style.display = "none";
    if (preview.style.display !== "block") dropContent.style.display = "grid";
  }

  function setPreviewFromFileBlob(blob) {
    if (lastObjectUrl) URL.revokeObjectURL(lastObjectUrl);
    lastObjectUrl = URL.createObjectURL(blob);
    showPreview(lastObjectUrl);
  }

  async function decodeWithBarcodeDetectorFromImageBlob(blob) {
    if (!("BarcodeDetector" in window)) return null;

    let detector;
    try {
      detector = new BarcodeDetector({ formats: ["qr_code"] });
    } catch {
      detector = new BarcodeDetector();
    }

    const bmp = await createImageBitmap(blob);
    try {
      const codes = await detector.detect(bmp);
      if (!codes || !codes.length) return null;
      return codes[0].rawValue || null;
    } finally {
      bmp.close?.();
    }
  }

  async function decodeWithQrServer(blob) {
    const formData = new FormData();
    formData.append("file", blob);

    const res = await fetch("https://api.qrserver.com/v1/read-qr-code/", {
      method: "POST",
      body: formData,
    });

    if (!res.ok) return null;

    const json = await res.json();
    const data = json?.[0]?.symbol?.[0]?.data;
    const err = json?.[0]?.symbol?.[0]?.error;

    if (!data || err) return null;
    return data;
  }

  async function decodeImage(blob, sourceLabel) {
    setStatus("warn", "Scanning…");
    renderOutput("", sourceLabel);

    try {
      // Local first (fast, private)
      const local = await decodeWithBarcodeDetectorFromImageBlob(blob);
      if (local) {
        setStatus("ok", "Decoded (local)");
        renderOutput(local, `${sourceLabel} • local`);
        toast("Decoded ✅");
        return;
      }

      // Fallback to API
      setStatus("warn", "Decoding via API…");
      const api = await decodeWithQrServer(blob);
      if (api) {
        setStatus("ok", "Decoded (API)");
        renderOutput(api, `${sourceLabel} • api`);
        toast("Decoded ✅");
        return;
      }

      setStatus("bad", "Not found");
      renderOutput("", sourceLabel);
      toast("Couldn't read QR. Try a clearer image.");
    } catch (e) {
      setStatus("bad", "Error");
      renderOutput("", sourceLabel);
      toast("Decode failed. Check your internet or browser support.");
    }
  }

  async function stopCamera() {
    scanning = false;
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    video.srcObject = null;
    hideVideo();
    stopCamBtn.disabled = true;
    cameraBtn.disabled = false;
  }

  async function handleFile(f, sourceLabel) {
    if (!f || !f.type || !f.type.startsWith("image/")) {
      toast("Please provide an image file.");
      return;
    }

    await stopCamera();
    setPreviewFromFileBlob(f);
    await decodeImage(f, sourceLabel);
  }

  // Drag & drop
  drop.addEventListener("dragover", (e) => {
    e.preventDefault();
    drop.classList.add("drag");
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("drag"));
  drop.addEventListener("drop", async (e) => {
    e.preventDefault();
    drop.classList.remove("drag");
    const f = e.dataTransfer?.files?.[0];
    if (f) await handleFile(f, "drop");
  });

  // Click upload (button + card)
  openBtn.addEventListener("click", () => fileInput.click());
  drop.addEventListener("click", (e) => {
  const target = e.target;
  if (target?.closest?.("button,a,textarea")) return;
  if (target === video) return;     // optional
  fileInput.click();
    });
  fileInput.addEventListener("change", async () => {
    const f = fileInput.files?.[0];
    if (f) await handleFile(f, "upload");
    fileInput.value = ""; // allow re-upload same file
  });

  // Paste image (Ctrl+V)
  document.addEventListener("paste", async (e) => {
    const items = e.clipboardData?.items || [];
    for (const it of items) {
      if (it.type && it.type.startsWith("image/")) {
        const blob = it.getAsFile();
        if (blob) {
          await handleFile(blob, "paste");
          break;
        }
      }
    }
  });

  // Camera scan
  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast("Camera not supported in this browser.");
      return;
    }

    await stopCamera();

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });

      video.srcObject = stream;
      showVideo();

      stopCamBtn.disabled = false;
      cameraBtn.disabled = true;

      scanning = true;
      setStatus("warn", "Camera scanning…");
      renderOutput("", "camera");

      if (!("BarcodeDetector" in window)) {
        setTag(
          supportTag,
          "warn",
          `<i class="fa-solid fa-microchip"></i><span>Detector: not supported (camera needs detector)</span>`
        );
        toast("Camera mode needs BarcodeDetector. Use image upload instead.");
        setStatus("warn", "Camera open (no detector)");
        return;
      }

      let detector;
      try {
        detector = new BarcodeDetector({ formats: ["qr_code"] });
      } catch {
        detector = new BarcodeDetector();
      }

      const scan = async () => {
        if (!scanning) return;

        try {
          const codes = await detector.detect(video);
          if (codes && codes.length) {
            const val = codes[0].rawValue || "";
            setStatus("ok", "Decoded (camera)");
            renderOutput(val, "camera • local");
            toast("Decoded ✅");
            await stopCamera();
            return;
          }
        } catch {
          // ignore and keep scanning
        }

        requestAnimationFrame(scan);
      };

      requestAnimationFrame(scan);
    } catch {
      toast("Camera permission denied.");
      setStatus("bad", "Camera blocked");
      cameraBtn.disabled = false;
      stopCamBtn.disabled = true;
    }
  }

  cameraBtn.addEventListener("click", startCamera);
  stopCamBtn.addEventListener("click", stopCamera);

  // Copy / open link
  copyBtn.addEventListener("click", async () => {
    const t = out.value.trim();
    if (!t) return toast("Nothing to copy.");
    try {
      await navigator.clipboard.writeText(t);
      toast("Copied ✅");
    } catch {
      toast("Copy blocked by browser.");
    }
  });

  openLinkBtn.addEventListener("click", () => {
    const t = out.value.trim();
    if (!t || !isLikelyUrl(t)) return;
    window.open(normalizeUrl(t), "_blank", "noopener,noreferrer");
  });

  // Reset
  resetBtn.addEventListener("click", async () => {
    await stopCamera();

    if (lastObjectUrl) {
      URL.revokeObjectURL(lastObjectUrl);
      lastObjectUrl = null;
    }

    fileInput.value = "";
    hidePreview();

    out.value = "";
    openLinkBtn.disabled = true;

    setStatus("ok", "Ready");
    sourceTag.innerHTML = `<i class="fa-solid fa-image"></i><span>Source: —</span>`;
    setTag(typeTag, null, `<i class="fa-solid fa-tag"></i><span>Type: —</span>`);
    lenTag.innerHTML = `<i class="fa-solid fa-align-left"></i><span>Length: 0</span>`;

    toast("Reset");
  });

  // Init detector support tag + initial UI
  (function init() {
    if ("BarcodeDetector" in window) {
      setTag(supportTag, "ok", `<i class="fa-solid fa-microchip"></i><span>Detector: BarcodeDetector ✅</span>`);
    } else {
      setTag(supportTag, "warn", `<i class="fa-solid fa-microchip"></i><span>Detector: fallback (API)</span>`);
    }

    setStatus("ok", "Ready");
    renderOutput("", "—");
    hidePreview();
    hideVideo();
    openLinkBtn.disabled = true;
  })();

  // Safety note: QR links can be malicious; verify before opening.
    })();
    window.addEventListener("beforeunload", () => {
    if (stream) stream.getTracks().forEach(t => t.stop());
    });

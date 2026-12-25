/* X PANEL STORE storefront
   API base points to the Cloudflare Worker created for this project. */
const API_BASE = "https://xpanel-api.xpanelstore.workers.dev";
const PUBLIC_WORKER_URL = "https://x-panel-whatsapp.xpanelstore.workers.dev";
const LIKES_WORKER_URL = "https://x-panel-likes.xpanelstore.workers.dev";
const $ = (id) => document.getElementById(id);
let products = [];
let selectedPackage = null;
const PRODUCT_ORDER_KEY = "xpanel_product_order_v1";

function applySavedProductOrder() {
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(PRODUCT_ORDER_KEY) || "[]"); } catch {}
  if (!Array.isArray(saved) || !saved.length) return;
  const rank = new Map(saved.map((id, index) => [Number(id), index]));
  products.sort((a, b) => (rank.get(Number(a.id)) ?? 1e9) - (rank.get(Number(b.id)) ?? 1e9));
}
function saveProductOrder() {
  localStorage.setItem(PRODUCT_ORDER_KEY, JSON.stringify(products.map(p => Number(p.id))));
}
function initProductReordering() {
  const list = $("adminProductList");
  if (!list || list.dataset.reorderReady) return;
  list.dataset.reorderReady = "1";
  let dragged = null, holdTimer = null, startY = 0, activePointer = null;
  const clearHold = () => { if (holdTimer) clearTimeout(holdTimer); holdTimer = null; };
  list.addEventListener("pointerdown", e => {
    const row = e.target.closest(".admin-product-row");
    if (!row || e.target.closest("button")) return;
    startY = e.clientY;
    activePointer = e.pointerId;
    clearHold();
    holdTimer = setTimeout(() => {
      dragged = row;
      row.classList.add("is-dragging");
      document.body.classList.add("product-reorder-active");
    }, 320);
  });
  list.addEventListener("pointermove", e => {
    if (activePointer !== e.pointerId) return;
    if (!dragged && Math.abs(e.clientY - startY) > 12) { clearHold(); return; }
    if (!dragged) return;
    e.preventDefault();
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest(".admin-product-row");
    if (!target || target === dragged) return;
    const rect = target.getBoundingClientRect();
    list.insertBefore(dragged, e.clientY < rect.top + rect.height / 2 ? target : target.nextSibling);
  });
  const finish = () => {
    clearHold();
    if (dragged) {
      dragged.classList.remove("is-dragging");
      const ids = [...list.querySelectorAll(".admin-product-row")].map(row => Number(row.dataset.productId));
      const byId = new Map(products.map(p => [Number(p.id), p]));
      products = ids.map(id => byId.get(id)).filter(Boolean);
      saveProductOrder();
      renderProductGrid();
      toast("Product order updated on this browser.");
    }
    dragged = null; activePointer = null;
    document.body.classList.remove("product-reorder-active");
  };
  list.addEventListener("pointerup", finish);
  list.addEventListener("pointercancel", finish);
}
const likeState = {};
const visitorId = getOrCreateVisitorId();
function getOrCreateVisitorId() {
  let id = localStorage.getItem("xpanel_visitor_id");
  if (!id) {
    id = (crypto.randomUUID ? crypto.randomUUID() : `v-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    localStorage.setItem("xpanel_visitor_id", id);
  }
  return id;
}
async function fetchLikeState(id) {
  try {
    const r = await fetch(`${LIKES_WORKER_URL}/api/likes/${Number(id)}?visitor=${encodeURIComponent(visitorId)}`);
    if (!r.ok) throw new Error("Likes unavailable");
    likeState[Number(id)] = await r.json();
  } catch {
    likeState[Number(id)] = likeState[Number(id)] || { count: 0, liked: false };
  }
}
let activeCategory = "All";
let adminToken = localStorage.getItem("xpanel_admin_token") || "";
const META_MARKER = "[[XPS_META:";

function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (adminToken) headers.Authorization = `Bearer ${adminToken}`;
  return fetch(`${API_BASE}${path}`, { ...options, headers });
}
function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2600);
}
function showMessage(id, message, error = false) {
  const el = $(id);
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("error", error);
}
function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));
}
function money(value, currency) {
  const n = Number(value || 0);
  return currency === "PKR"
    ? `Rs. ${n.toLocaleString("en-PK")}`
    : `$${n.toFixed(2)}`;
}
function imageMarkup(src, name, extra = "") {
  const safe = escapeHTML(src || "");
  return safe
    ? `<img src="${safe}" alt="${escapeHTML(name)}" onerror="this.outerHTML='<div class=&quot;image-placeholder&quot;>X</div>'">`
    : `<div class="image-placeholder">X</div>`;
}
function formatStatus(status) {
  return status === "offline"
    ? '<span class="status offline">Maintenance</span>'
    : '<span class="status online">Online</span>';
}
function unpackProduct(product) {
  const raw = String(product.description || "");
  const match = raw.match(/\n?\[\[XPS_META:(.*?)\]\]\s*$/s);
  let type = product.product_type || "";
  let videoUrl = "";
  let description = raw;
  if (match) {
    try { const meta = JSON.parse(match[1]); type = meta.type || type; videoUrl = meta.video_url || ""; } catch {}
    description = raw.slice(0, match.index).trimEnd();
  }
  return { ...product, description, product_type: type, video_url: videoUrl };
}
function packDescription(description, type, videoUrl = "") {
  return `${String(description || "").trim()}\n\n${META_MARKER}${JSON.stringify({ type, video_url: videoUrl })}]]`;
}
function completePackages(items) {
  return (Array.isArray(items) ? items : []).filter(pkg => {
    const pkr = pkg.price_pkr, usd = pkg.price_usd;
    return pkr !== null && pkr !== undefined && pkr !== "" && usd !== null && usd !== undefined && usd !== "" && Number.isFinite(Number(pkr)) && Number.isFinite(Number(usd));
  });
}
function typeBadge(type) {
  return type ? `<span class="type-badge">${escapeHTML(type)}</span>` : "";
}
function syncMenu() {
  const adminLink = $("menuAdminLink");
  if (adminLink) adminLink.classList.toggle("hidden", !adminToken);
}
function addDurationRow(duration = "", pkr = "", usd = "", packageId = "") {
  const row = document.createElement("div");
  row.className = "duration-price-row";
  if (packageId) row.dataset.packageId = String(packageId);
  row.innerHTML = `
    <input class="duration-name" type="text" maxlength="60" placeholder="e.g. 2 Hours / 45 Days" aria-label="Time duration" value="${escapeHTML(duration)}">
    <input class="duration-pkr" type="number" min="0" step="0.01" placeholder="PKR price" aria-label="PKR price" value="${escapeHTML(pkr)}">
    <input class="duration-usd" type="number" min="0" step="0.01" placeholder="USD price" aria-label="USD price" value="${escapeHTML(usd)}">
    <button class="remove-duration-btn" type="button" aria-label="Remove duration" title="Remove duration">×</button>`;
  $("durationPriceList").appendChild(row);
  row.querySelector(".remove-duration-btn").addEventListener("click", () => row.remove());
  return row;
}
function resetDurationRows(existing = []) {
  const list = $("durationPriceList");
  list.innerHTML = "";
  const byDuration = new Map((Array.isArray(existing) ? existing : []).map(pkg => [String(pkg.duration), pkg]));
  const names = [];
  for (const pkg of (Array.isArray(existing) ? existing : [])) {
    if (pkg.duration && !names.includes(String(pkg.duration))) names.push(String(pkg.duration));
  }
  names.forEach(name => {
    const pkg = byDuration.get(name);
    addDurationRow(name, pkg?.price_pkr ?? "", pkg?.price_usd ?? "", pkg?.id ?? "");
  });
  if (!names.length) addDurationRow();
}
async function loadPackagePrices(productId) {
  const product = products.find(p => Number(p.id) === Number(productId));
  let existing = Array.isArray(product?.packages) ? product.packages : [];
  if (productId) {
    try {
      const response = await api(`/api/products/${Number(productId)}`);
      if (response.ok) {
        const detail = await response.json();
        existing = Array.isArray(detail.packages) ? detail.packages : [];
        if (product) product.packages = existing;
      }
    } catch {}
  }
  resetDurationRows(existing);
}
function readImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve("");
    if (!file.type.startsWith("image/")) return reject(new Error("Please choose an image file."));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected image."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("This image could not be opened."));
      img.onload = () => {
        const maxSide = 1100;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL("image/jpeg", 0.78);
        if (data.length > 700_000) return reject(new Error("Image is still too large. Please choose a smaller image."));
        resolve(data);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
function setView(view) {
  $("productView").classList.toggle("hidden", view !== "product");
  $("adminSection").classList.toggle("hidden", view !== "admin");
  $("diamondTopupSection").classList.toggle("hidden", view !== "diamond");
  document.querySelector("main").classList.toggle("hidden", view !== "store");
  if (view === "store") {
    history.replaceState({}, "", "index.html");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}
async function loadProducts() {
  const grid = $("productGrid");
  try {
    const res = await api("/api/products");
    if (!res.ok) throw new Error("Could not load products");
    products = (await res.json()).map(unpackProduct);
    applySavedProductOrder();
    await Promise.all(products.map(async product => {
      try {
        const detailRes = await api(`/api/products/${Number(product.id)}`);
        if (detailRes.ok) {
          const detail = unpackProduct(await detailRes.json());
          product.packages = completePackages(detail.packages);
        }
      } catch {}
    }));
    $("itemCount").textContent = `${products.length} product${products.length === 1 ? "" : "s"}`;
    if (!products.length) {
      grid.innerHTML = '<div class="empty-state">No products have been added yet. Please check back soon.</div>';
      return;
    }
    renderProductGrid();
  } catch (err) {
    grid.innerHTML = '<div class="empty-state">Store connection is not ready. Please refresh in a moment.</div>';
    $("itemCount").textContent = "Connection unavailable";
  }
}
function likeMarkup(id) {
  const state = likeState[Number(id)] || { count: 0, liked: false };
  const liked = !!state.liked;
  return `<button type="button" class="like-product-btn ${liked ? "liked" : ""}" data-like="${Number(id)}" aria-label="${liked ? "Unlike" : "Like"} product" aria-pressed="${liked}"><span class="heart-icon" aria-hidden="true">${liked ? "♥" : "♡"}</span><small>${Number(state.count || 0).toLocaleString()}</small></button>`;
}
async function toggleLike(id) {
  const productId = Number(id);
  const previous = likeState[productId] || { count: 0, liked: false };
  const method = previous.liked ? "DELETE" : "POST";
  document.querySelectorAll(`.like-product-btn[data-like="${productId}"]`).forEach(btn => btn.classList.add("is-loading"));
  try {
    const response = await fetch(`${LIKES_WORKER_URL}/api/likes/${productId}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitorId })
    });
    if (!response.ok) throw new Error("Like update failed");
    await response.json();
    await fetchLikeState(productId);
    document.querySelectorAll(`.like-product-btn[data-like="${productId}"]`).forEach(btn => {
      const state = likeState[productId];
      btn.classList.toggle("liked", !!state.liked);
      btn.classList.remove("is-loading");
      btn.classList.add("heart-pop");
      btn.setAttribute("aria-pressed", String(!!state.liked));
      btn.setAttribute("aria-label", state.liked ? "Unlike product" : "Like product");
      btn.querySelector(".heart-icon").textContent = state.liked ? "♥" : "♡";
      btn.querySelector("small").textContent = Number(state.count || 0).toLocaleString();
      setTimeout(() => btn.classList.remove("heart-pop"), 500);
    });
  } catch {
    document.querySelectorAll(`.like-product-btn[data-like="${productId}"]`).forEach(btn => btn.classList.remove("is-loading"));
    toast("Likes are not connected yet. Please try again shortly.");
  }
}
function initCategoryFilters() {
  const filters = $("categoryFilters");
  if (!filters || filters.dataset.ready) return;
  filters.dataset.ready = "1";
  filters.querySelectorAll("[data-category]").forEach(button => button.addEventListener("click", () => {
    activeCategory = button.dataset.category;
    filters.querySelectorAll("[data-category]").forEach(item => {
      const selected = item === button;
      item.classList.toggle("active", selected);
      item.setAttribute("aria-pressed", String(selected));
    });
    renderProductGrid();
  }));
}
function renderProductGrid() {
    const grid = $("productGrid");
    const sorted = [...products].sort((a, b) => (a.status === "offline") - (b.status === "offline"));
    const visible = activeCategory === "All" ? sorted : sorted.filter(p => String(p.product_type || "").toLowerCase() === activeCategory.toLowerCase());
    $("itemCount").textContent = `${visible.length} product${visible.length === 1 ? "" : "s"}`;
    if (!visible.length) {
      grid.innerHTML = '<div class="empty-state">No products found in this category.</div>';
      return;
    }
    grid.innerHTML = visible.map(p => `
      <article class="product-card" data-id="${Number(p.id)}" tabindex="0" role="button" aria-label="View ${escapeHTML(p.name)}">
        <div class="product-image">${imageMarkup(p.image_url, p.name)}${formatStatus(p.status)}</div>
        <div class="product-copy">
          <div class="product-badges">${typeBadge(p.product_type)}</div>
          <h3>${escapeHTML(p.name)}</h3>
          <div class="card-price"><span>PRICE</span><strong>${completePackages(p.packages).length ? money(Math.min(...completePackages(p.packages).map(x => Number(x.price_pkr))), "PKR") : "Price coming soon"}</strong></div>
          <div class="card-foot"><span>View packages & details</span><strong>VIEW DETAILS ↗</strong></div>
        </div>
      </article>`).join("");
    grid.querySelectorAll(".product-card").forEach(card => {
      const open = () => openProduct(Number(card.dataset.id));
      card.addEventListener("click", open);
      card.addEventListener("keydown", e => { if (e.key === "Enter") open(); });
    });
    grid.querySelectorAll(".like-product-btn").forEach(btn => btn.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); toggleLike(btn.dataset.like); }));
    grid.querySelectorAll(".share-product-btn").forEach(btn => btn.addEventListener("click", async e => {
      e.preventDefault(); e.stopPropagation();
      const product = products.find(x => Number(x.id) === Number(btn.dataset.share));
      if (!product) return;
      const url = `${location.origin}${location.pathname}?product=${Number(product.id)}`;
      try {
        if (navigator.share) await navigator.share({ title: product.name, text: `View ${product.name} at X PANEL STORE`, url });
        else if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(url); toast("Product link copied."); }
        else { window.prompt("Copy product link:", url); }
      } catch (err) { if (err.name !== "AbortError") toast("Could not share this product link."); }
    }));
}
async function openProduct(id) {
  try {
    const res = await api(`/api/products/${id}`);
    if (!res.ok) throw new Error("Product not found");
    const p = unpackProduct(await res.json());
    await fetchLikeState(p.id);
    selectedPackage = null;
    $("productDetail").innerHTML = `
      <div class="detail-image">${imageMarkup(p.image_url, p.name)}</div>
      <div class="detail-info">
        <p class="eyebrow">PRODUCT DETAILS</p>
        <h1>${escapeHTML(p.name)}</h1>
        <div class="detail-meta">${typeBadge(p.product_type)}${formatStatus(p.status)}</div>
        <div class="product-detail-social"><button type="button" class="share-product-btn" id="detailShare">↗ Share product</button>${likeMarkup(p.id)}</div>
        ${p.video_url ? `<a class="youtube-gameplay-btn" href="${escapeHTML(p.video_url)}" target="_blank" rel="noopener noreferrer"><img class="youtube-icon" src="assets/youtube-icon.png" alt=""> Gameplay Video</a>` : ""}
        <h3 class="package-title">Choose your package</h3>
        <div class="package-list" id="packageList"></div>
        <div class="payment-method-wrap"><h3 class="payment-heading">Choose payment method</h3><div class="payment-methods" id="paymentMethods" role="group" aria-label="Payment method"><button type="button" class="payment-method selected" data-method="EasyPaisa"><img src="assets/easypaisa.png" alt=""> <span>EasyPaisa</span></button><button type="button" class="payment-method" data-method="JazzCash"><img src="assets/jazzcash.png" alt=""> <span>JazzCash</span></button><button type="button" class="payment-method" data-method="Binance"><img src="assets/binance.png" alt=""> <span>Binance</span></button></div></div>
        <div class="detail-actions">
          <button class="primary-btn" id="buyButton" disabled><svg class="cart-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h2l2.2 11.1a2 2 0 0 0 2 1.6h8.9a2 2 0 0 0 1.9-1.4L22 8H6"/><circle cx="10" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/></svg><span>Choose a package to buy</span></button>
        </div>
        <h3 class="details-heading">Product details</h3>
        <div class="detail-description">${escapeHTML(p.description || "No additional details have been added.")}</div>
      </div>`;
    const detailShare = $("detailShare");
    detailShare.addEventListener("click", async () => {
      const url = `${location.origin}${location.pathname}?product=${Number(p.id)}`;
      try { if (navigator.share) await navigator.share({ title:p.name, text:`View ${p.name} at X PANEL STORE`, url }); else { await navigator.clipboard.writeText(url); toast("Product link copied."); } }
      catch (err) { if (err.name !== "AbortError") toast("Could not share this product link."); }
    });
    const detailLike = $("productDetail").querySelector(".like-product-btn");
    detailLike.addEventListener("click", () => toggleLike(detailLike.dataset.like));
    let selectedPaymentMethod = "EasyPaisa";
    document.querySelectorAll(".payment-method").forEach(button => button.addEventListener("click", () => {
      selectedPaymentMethod = button.dataset.method;
      document.querySelectorAll(".payment-method").forEach(item => item.classList.toggle("selected", item === button));
    }));
    const list = $("packageList");
    const packages = completePackages(p.packages);
    if (!packages.length) list.innerHTML = '<div class="empty-state">Packages have not been added yet.</div>';
    else list.innerHTML = packages.map(pkg => `
      <button class="package-option" data-package="${Number(pkg.id)}">
        <span>${escapeHTML(pkg.duration)}</span>
        <div class="price-pair"><strong>${money(pkg.price_pkr, "PKR")}</strong><small class="usd-price">USD: ${money(pkg.price_usd, "USD")}</small></div>
      </button>`).join("");
    list.querySelectorAll(".package-option").forEach((button, index) => {
      button.addEventListener("click", () => {
        selectedPackage = packages[index];
        list.querySelectorAll(".package-option").forEach(x => x.classList.remove("selected"));
        button.classList.add("selected");
        $("buyButton").disabled = p.status === "offline";
        $("buyButton").querySelector("span").textContent = p.status === "offline" ? "Currently unavailable" : "Buy now";
      });
    });
    $("buyButton").addEventListener("click", async () => {
      if (!selectedPackage || p.status === "offline") return;
      try {
        const settingsRes = await fetch(PUBLIC_WORKER_URL);
        if (!settingsRes.ok) throw new Error("WhatsApp Worker is unavailable");
        const settings = await settingsRes.json();
        const number = String(settings.whatsappNumber || "").replace(/\D/g, "");
        if (!number) { toast("WhatsApp number has not been set by the admin."); return; }
        const message = `Hello, I want to buy:\nProduct: ${p.name}\nPackage: ${selectedPackage.duration}\nPrice: ${money(selectedPackage.price_pkr, "PKR")} / ${money(selectedPackage.price_usd, "USD")}\nPayment Method: ${selectedPaymentMethod}`;
        window.open(`https://wa.me/${number}?text=${encodeURIComponent(message)}`, "_blank", "noopener");
      } catch (e) {
        toast("WhatsApp contact is temporarily unavailable. Please try again later.");
      }
    });
    setView("product");
    history.pushState({ view: "product", id }, "", `?product=${id}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (err) {
    toast("Could not open this product.");
  }
}
function showAdmin() {
  setView("admin");
  $("adminLoginPanel").classList.toggle("hidden", !!adminToken);
  $("adminDashboard").classList.toggle("hidden", !adminToken);
  history.pushState({ view: "admin" }, "", "#admin");
  if (adminToken) refreshAdmin();
}
async function refreshAdmin() {
  await loadProducts();
  $("packageProduct").innerHTML = '<option value="">Choose a product</option>' +
    products.map(p => `<option value="${Number(p.id)}">${escapeHTML(p.name)}</option>`).join("");
  $("adminProductList").innerHTML = products.length ? `<p class="field-hint reorder-hint">Hold a product and drag it up or down to change its order.</p>` + products.map(p => `
    <div class="admin-product-row" data-product-id="${Number(p.id)}" aria-label="Hold and drag to reorder">
      <div class="product-row-title"><span class="drag-handle" aria-hidden="true">⠿</span><div><strong>${escapeHTML(p.name)}</strong><small>${escapeHTML(p.product_type || "Type not set")} · ${escapeHTML(p.status || "online")} · ID ${Number(p.id)}</small></div></div>
      <div class="row-actions">
        <button data-edit="${Number(p.id)}">Edit</button>
        <button class="delete-btn" data-delete="${Number(p.id)}">Delete</button>
      </div>
    </div>`).join("") : '<p class="muted">No products added yet.</p>';
  $("adminProductList").querySelectorAll("[data-edit]").forEach(btn =>
    btn.addEventListener("click", () => startEdit(Number(btn.dataset.edit))));
  $("adminProductList").querySelectorAll("[data-delete]").forEach(btn =>
    btn.addEventListener("click", () => deleteProduct(Number(btn.dataset.delete))));
  initProductReordering();
}
async function startEdit(id) {
  const p = products.find(x => Number(x.id) === id);
  if (!p) return;
  $("editProductId").value = p.id;
  $("productName").value = p.name || "";
  $("productType").value = p.product_type || "";
  $("productDescription").value = p.description || "";
  $("productImage").value = p.image_url || "";
  $("productImageFile").value = "";
  showImagePreview(p.image_url || "");
  $("productVideo").value = p.video_url || "";
  $("productStatus").value = p.status || "online";
  $("productFormTitle").textContent = "Edit product";
  $("saveProductBtn").textContent = "Update product";
  $("cancelEditBtn").classList.remove("hidden");
  $("productForm").scrollIntoView({ behavior: "smooth", block: "start" });
}
async function deleteProduct(id) {
  if (!confirm("Delete this product and its packages?")) return;
  const r = await api(`/api/products/${id}`, { method: "DELETE" });
  if (!r.ok) { toast("Could not delete product."); return; }
  toast("Product deleted.");
  await refreshAdmin();
}
function showImagePreview(src) {
  const preview = $("productImagePreview");
  if (!src) { preview.classList.add("hidden"); preview.innerHTML = ""; return; }
  preview.innerHTML = `<img src="${escapeHTML(src)}" alt="Selected product image"><span>Image selected</span>`;
  preview.classList.remove("hidden");
}
function resetProductForm() {
  $("productForm").reset();
  $("productImage").value = "";
  showImagePreview("");
  $("editProductId").value = "";
  $("productType").value = "";
  $("productVideo").value = "";
  $("productFormTitle").textContent = "Add a product";
  $("saveProductBtn").textContent = "Save product";
  $("cancelEditBtn").classList.add("hidden");
}
async function renderSavedPackages(productId) {
  const target = $("savedPackageList");
  if (!target) return;
  if (!productId) { target.innerHTML = '<p class="field-hint">Choose a product to view its saved prices.</p>'; return; }
  try {
    const r = await api(`/api/products/${Number(productId)}`);
    if (!r.ok) throw new Error();
    const detail = await r.json();
    const list = completePackages(detail.packages);
    target.innerHTML = list.length ? list.map(pkg => `
      <div class="saved-package-row"><div><strong>${escapeHTML(pkg.duration)}</strong><small>${money(pkg.price_pkr,"PKR")} · USD ${money(pkg.price_usd,"USD")}</small></div><button type="button" class="delete-btn" data-package-delete="${Number(pkg.id)}">Delete</button></div>`).join("") : '<p class="field-hint">No complete package prices saved yet.</p>';
    target.querySelectorAll("[data-package-delete]").forEach(btn => btn.addEventListener("click", async () => {
      if (!confirm("Delete this package price?")) return;
      btn.disabled = true;
      try {
        const del = await api(`/api/packages/${Number(btn.dataset.packageDelete)}`, { method: "DELETE" });
        if (!del.ok) throw new Error();
        await renderSavedPackages(productId);
        await loadPackagePrices(productId);
        toast("Package price deleted.");
      } catch { btn.disabled = false; toast("Could not delete this price. Check the Worker package DELETE route."); }
    }));
  } catch { target.innerHTML = '<p class="field-hint">Could not load saved package prices.</p>'; }
}
function initAdmin() {
  $("loginForm").addEventListener("submit", async e => {
    e.preventDefault();
    showMessage("loginMessage", "Signing in…");
    try {
      const r = await fetch(`${API_BASE}/api/login`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: $("adminUsername").value, password: $("adminPassword").value })
      });
      const data = await r.json();
      if (!r.ok || !data.token) throw new Error(data.error || "Login failed");
      adminToken = data.token;
      localStorage.setItem("xpanel_admin_token", adminToken);
      $("adminLoginPanel").classList.add("hidden");
      $("adminDashboard").classList.remove("hidden");
      $("adminPassword").value = "";
      await refreshAdmin();
      syncMenu();
      toast("Admin login successful.");
    } catch (err) {
      showMessage("loginMessage", err.message || "Login failed.", true);
    }
  });
  $("logoutBtn").addEventListener("click", () => {
    adminToken = "";
    localStorage.removeItem("xpanel_admin_token");
    $("adminDashboard").classList.add("hidden");
    $("adminLoginPanel").classList.remove("hidden");
    syncMenu();
    toast("Logged out.");
  });
  $("productForm").addEventListener("submit", async e => {
    e.preventDefault();
    const id = $("editProductId").value;
    const selectedFile = $("productImageFile").files[0];
    if (selectedFile) {
      try {
        showMessage("productMessage", "Preparing product image…");
        $("productImage").value = await readImageFile(selectedFile);
      } catch (err) {
        showMessage("productMessage", err.message, true);
        return;
      }
    }
    const imageValue = $("productImage").value.trim();
    const typeValue = $("productType").value;
    const nameValue = $("productName").value.trim();
    if (!nameValue) return showMessage("productMessage", "Enter the product name.", true);
    if (!typeValue) return showMessage("productMessage", "Choose Root, Non-Root, PC or iOS.", true);
    if (!imageValue) return showMessage("productMessage", "Upload a product image before saving.", true);
    const body = {
      name: nameValue,
      description: packDescription($("productDescription").value, typeValue, $("productVideo").value.trim()),
      image_url: imageValue,
      status: $("productStatus").value
    };
    try {
      const r = await api(id ? `/api/products/${id}` : "/api/products", {
        method: id ? "PUT" : "POST", body: JSON.stringify(body)
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Could not save product");
      showMessage("productMessage", id ? "Product updated." : "Product added.");
      resetProductForm();
      await refreshAdmin();
    } catch (err) { showMessage("productMessage", err.message, true); }
  });
  $("cancelEditBtn").addEventListener("click", resetProductForm);
  resetDurationRows();
  $("addDurationBtn").addEventListener("click", () => {
    const row = addDurationRow();
    row.querySelector(".duration-name").focus();
    row.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
  $("packageProduct").addEventListener("change", e => { loadPackagePrices(e.target.value); renderSavedPackages(e.target.value); });
  $("packageForm").addEventListener("submit", async e => {
    e.preventDefault();
    const productId = $("packageProduct").value;
    if (!productId) return showMessage("packageMessage", "Choose a product first.", true);
    const submitBtn = $("savePackagesBtn");
    if (submitBtn.disabled) return;
    const rows = [...document.querySelectorAll(".duration-price-row")];
    const entries = [];
    const seen = new Set();
    for (const row of rows) {
      const duration = row.querySelector(".duration-name").value.trim();
      const pkrValue = row.querySelector(".duration-pkr").value;
      const usdValue = row.querySelector(".duration-usd").value;
      const hasAnyPrice = pkrValue !== "" || usdValue !== "";
      if (!duration && !hasAnyPrice) continue;
      if (!duration) return showMessage("packageMessage", "Enter a duration name for every priced row.", true);
      const key = duration.toLowerCase();
      if (seen.has(key)) return showMessage("packageMessage", `The duration "${duration}" is repeated.`, true);
      seen.add(key);
      if (pkrValue === "" || usdValue === "") return showMessage("packageMessage", `Enter both PKR and USD prices for ${duration}.`, true);
      entries.push({ row, duration, price_pkr: Number(pkrValue), price_usd: Number(usdValue) });
    }
    if (!entries.length) return showMessage("packageMessage", "Enter at least one duration and its prices.", true);
    submitBtn.disabled = true;
    try {
      showMessage("packageMessage", "Saving package prices…");
      const detailResponse = await api(`/api/products/${productId}`);
      if (!detailResponse.ok) throw new Error("Could not load existing package prices.");
      const detail = await detailResponse.json();
      const existing = Array.isArray(detail.packages) ? detail.packages : [];
      const retainedIds = new Set();
      for (const item of entries) {
        const oldId = item.row.dataset.packageId ? Number(item.row.dataset.packageId) : null;
        const match = existing.find(pkg => Number(pkg.id) === oldId) ||
          existing.find(pkg => String(pkg.duration).toLowerCase() === item.duration.toLowerCase());
        const body = { duration: item.duration, price_pkr: item.price_pkr, price_usd: item.price_usd };
        const response = match
          ? await api(`/api/packages/${Number(match.id)}`, { method: "PUT", body: JSON.stringify(body) })
          : await api(`/api/products/${productId}/packages`, { method: "POST", body: JSON.stringify(body) });
        if (!response.ok) throw new Error(`Could not save ${item.duration}.`);
        if (match) retainedIds.add(Number(match.id));
      }
      // Removing a saved row from the editor also removes that package from the product.
      const namesStillPresent = new Set(entries.map(x => x.duration.toLowerCase()));
      for (const pkg of existing) {
        if (!retainedIds.has(Number(pkg.id)) && !namesStillPresent.has(String(pkg.duration).toLowerCase())) {
          const del = await api(`/api/packages/${Number(pkg.id)}`, { method: "DELETE" });
          if (!del.ok) throw new Error(`Could not remove ${pkg.duration}.`);
        }
      }
      await refreshAdmin();
      $("packageProduct").value = productId;
      await loadPackagePrices(productId);
      await renderSavedPackages(productId);
      showMessage("packageMessage", "Durations and prices saved successfully.");
    } catch (err) { showMessage("packageMessage", err.message, true); }
    finally { submitBtn.disabled = false; }
  });
  document.querySelectorAll(".tab-btn").forEach(btn => btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach(x => x.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach(x => x.classList.add("hidden"));
    btn.classList.add("active");
    $(btn.dataset.tab).classList.remove("hidden");
  }));
}
function init() {
  $("year").textContent = "2027";
  initCategoryFilters();
  setTimeout(() => $("loader").classList.add("done"), 4000);
  const observer = new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting) { entry.target.classList.add("visible"); observer.unobserve(entry.target); }
  }), { threshold: .12 });
  document.querySelectorAll(".reveal").forEach(el => observer.observe(el));
  $("adminLink").addEventListener("click", e => { e.preventDefault(); showAdmin(); });
  $("adminBack").addEventListener("click", () => setView("store"));
  $("backToStore").addEventListener("click", () => setView("store"));
  $("diamondBackToStore").addEventListener("click", () => setView("store"));
  $("diamondTopupLink").addEventListener("click", e => {
    e.preventDefault();
    menuPanel.classList.add("hidden");
    menuToggle.classList.remove("active");
    menuToggle.setAttribute("aria-expanded", "false");
    setView("diamond");
    history.pushState({ view: "diamond" }, "", "#diamond-topup");
  });
  document.documentElement.dataset.theme = "dark";
  const menuToggle = $("menuToggle");
  const menuPanel = $("menuPanel");
  menuToggle.addEventListener("click", () => {
    const isOpen = !menuPanel.classList.contains("hidden");
    menuPanel.classList.toggle("hidden", isOpen);
    menuToggle.classList.toggle("active", !isOpen);
    menuToggle.setAttribute("aria-expanded", String(!isOpen));
  });
  document.querySelectorAll("[data-menu-close]").forEach(link => link.addEventListener("click", () => {
    menuPanel.classList.add("hidden"); menuToggle.classList.remove("active"); menuToggle.setAttribute("aria-expanded", "false");
  }));
  document.addEventListener("click", e => {
    if (!$("menuWrap").contains(e.target)) {
      menuPanel.classList.add("hidden"); menuToggle.classList.remove("active"); menuToggle.setAttribute("aria-expanded", "false");
    }
  });
  syncMenu();
  $("togglePassword").addEventListener("click", () => {
    const field = $("adminPassword");
    const visible = field.type === "password";
    field.type = visible ? "text" : "password";
    $("togglePassword").classList.toggle("is-visible", visible);
    $("togglePassword").setAttribute("aria-label", visible ? "Hide password" : "Show password");
    $("togglePassword").title = visible ? "Hide password" : "Show password";
  });
  $("productImageFile").addEventListener("change", async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = await readImageFile(file);
      $("productImage").value = data;
      showImagePreview(data);
    } catch (err) {
      e.target.value = "";
      showMessage("productMessage", err.message, true);
    }
  });
  initAdmin();
  syncMenu();
  loadProducts();
  const params = new URLSearchParams(location.search);
  if (params.has("product")) openProduct(Number(params.get("product")));
  else if (location.hash === "#admin") showAdmin();
  else if (location.hash === "#diamond-topup") setView("diamond");
  window.addEventListener("popstate", () => {
    const p = new URLSearchParams(location.search);
    if (p.has("product")) openProduct(Number(p.get("product")));
    else if (location.hash === "#admin") showAdmin();
    else if (location.hash === "#diamond-topup") setView("diamond");
    else setView("store");
  });
}
document.addEventListener("DOMContentLoaded", init);

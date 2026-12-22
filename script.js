/* X PANEL STORE storefront
   API base points to the Cloudflare Worker created for this project. */
const API_BASE = "https://xpanel-api.xpanelstore.workers.dev";
const $ = (id) => document.getElementById(id);
let products = [];
let selectedPackage = null;
let adminToken = sessionStorage.getItem("xpanel_admin_token") || "";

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
function setView(view) {
  $("productView").classList.toggle("hidden", view !== "product");
  $("adminSection").classList.toggle("hidden", view !== "admin");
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
    products = await res.json();
    $("itemCount").textContent = `${products.length} product${products.length === 1 ? "" : "s"}`;
    if (!products.length) {
      grid.innerHTML = '<div class="empty-state">No products have been added yet. Please check back soon.</div>';
      return;
    }
    grid.innerHTML = products.map(p => `
      <article class="product-card" data-id="${Number(p.id)}" tabindex="0" role="button" aria-label="View ${escapeHTML(p.name)}">
        <div class="product-image">${imageMarkup(p.image_url, p.name)}${formatStatus(p.status)}</div>
        <div class="product-copy">
          <h3>${escapeHTML(p.name)}</h3>
          <p>${escapeHTML(p.description || "View product details and available packages.")}</p>
          <div class="card-foot"><span>View product details</span><strong>VIEW DETAILS ↗</strong></div>
        </div>
      </article>`).join("");
    grid.querySelectorAll(".product-card").forEach(card => {
      const open = () => openProduct(Number(card.dataset.id));
      card.addEventListener("click", open);
      card.addEventListener("keydown", e => { if (e.key === "Enter") open(); });
    });
  } catch (err) {
    grid.innerHTML = '<div class="empty-state">Store connection is not ready. Please refresh in a moment.</div>';
    $("itemCount").textContent = "Connection unavailable";
  }
}
async function openProduct(id) {
  try {
    const res = await api(`/api/products/${id}`);
    if (!res.ok) throw new Error("Product not found");
    const p = await res.json();
    selectedPackage = null;
    $("productDetail").innerHTML = `
      <div class="detail-image">${imageMarkup(p.image_url, p.name)}</div>
      <div class="detail-info">
        <p class="eyebrow">PRODUCT DETAILS</p>
        <h1>${escapeHTML(p.name)}</h1>
        <div class="detail-description">${escapeHTML(p.description || "No additional description has been added.")}</div>
        <div class="detail-status">${formatStatus(p.status)}</div>
        <h3 class="package-title">Choose your package</h3>
        <div class="package-list" id="packageList"></div>
        <div class="detail-actions">
          <button class="primary-btn" id="buyButton" disabled>Choose a package to buy</button>
          <button class="download-btn" id="downloadButton" ${p.download_url ? "" : "disabled"}>Download product file</button>
        </div>
        <p class="detail-note">Select a package to see its price. The download button opens the product file link supplied by the store administrator.</p>
      </div>`;
    const list = $("packageList");
    const packages = Array.isArray(p.packages) ? p.packages : [];
    if (!packages.length) list.innerHTML = '<div class="empty-state">Packages have not been added yet.</div>';
    else list.innerHTML = packages.map(pkg => `
      <button class="package-option" data-package="${Number(pkg.id)}">
        <span>${escapeHTML(pkg.duration)}</span>
        <strong>${money(pkg.price_pkr, "PKR")}</strong>
        <small>${money(pkg.price_usd, "USD")}</small>
      </button>`).join("");
    list.querySelectorAll(".package-option").forEach((button, index) => {
      button.addEventListener("click", () => {
        selectedPackage = packages[index];
        list.querySelectorAll(".package-option").forEach(x => x.classList.remove("selected"));
        button.classList.add("selected");
        $("buyButton").disabled = p.status === "offline";
        $("buyButton").textContent = p.status === "offline"
          ? "Currently unavailable"
          : `Buy now · ${money(selectedPackage.price_pkr, "PKR")}`;
      });
    });
    $("buyButton").addEventListener("click", async () => {
      if (!selectedPackage || p.status === "offline") return;
      try {
        const settingsRes = await api("/api/settings");
        if (!settingsRes.ok) throw new Error("WhatsApp setting is not public yet");
        const settings = await settingsRes.json();
        const number = String(settings.whatsapp_number || "").replace(/\D/g, "");
        if (!number) { toast("WhatsApp number has not been set by the admin."); return; }
        const message = `Hello, I want to buy:\nProduct: ${p.name}\nPackage: ${selectedPackage.duration}\nPrice: ${money(selectedPackage.price_pkr, "PKR")} / ${money(selectedPackage.price_usd, "USD")}`;
        window.open(`https://wa.me/${number}?text=${encodeURIComponent(message)}`, "_blank", "noopener");
      } catch (e) {
        toast("WhatsApp setting is not available yet. Admin setup is required.");
      }
    });
    $("downloadButton").addEventListener("click", () => {
      if (!p.download_url) return;
      window.open(p.download_url, "_blank", "noopener,noreferrer");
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
  $("adminProductList").innerHTML = products.length ? products.map(p => `
    <div class="admin-product-row">
      <div><strong>${escapeHTML(p.name)}</strong><small>${escapeHTML(p.status || "online")} · ID ${Number(p.id)}</small></div>
      <div class="row-actions">
        <button data-edit="${Number(p.id)}">Edit</button>
        <button class="delete-btn" data-delete="${Number(p.id)}">Delete</button>
      </div>
    </div>`).join("") : '<p class="muted">No products added yet.</p>';
  $("adminProductList").querySelectorAll("[data-edit]").forEach(btn =>
    btn.addEventListener("click", () => startEdit(Number(btn.dataset.edit))));
  $("adminProductList").querySelectorAll("[data-delete]").forEach(btn =>
    btn.addEventListener("click", () => deleteProduct(Number(btn.dataset.delete))));
  try {
    const r = await api("/api/settings");
    if (r.ok) $("whatsappNumber").value = (await r.json()).whatsapp_number || "";
  } catch {}
}
async function startEdit(id) {
  const p = products.find(x => Number(x.id) === id);
  if (!p) return;
  $("editProductId").value = p.id;
  $("productName").value = p.name || "";
  $("productDescription").value = p.description || "";
  $("productImage").value = p.image_url || "";
  $("productDownload").value = p.download_url || "";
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
function resetProductForm() {
  $("productForm").reset();
  $("editProductId").value = "";
  $("productFormTitle").textContent = "Add a product";
  $("saveProductBtn").textContent = "Save product";
  $("cancelEditBtn").classList.add("hidden");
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
      sessionStorage.setItem("xpanel_admin_token", adminToken);
      $("adminLoginPanel").classList.add("hidden");
      $("adminDashboard").classList.remove("hidden");
      $("adminPassword").value = "";
      await refreshAdmin();
      toast("Admin login successful.");
    } catch (err) {
      showMessage("loginMessage", err.message || "Login failed.", true);
    }
  });
  $("logoutBtn").addEventListener("click", () => {
    adminToken = "";
    sessionStorage.removeItem("xpanel_admin_token");
    $("adminDashboard").classList.add("hidden");
    $("adminLoginPanel").classList.remove("hidden");
    toast("Logged out.");
  });
  $("productForm").addEventListener("submit", async e => {
    e.preventDefault();
    const id = $("editProductId").value;
    const body = {
      name: $("productName").value.trim(),
      description: $("productDescription").value.trim(),
      image_url: $("productImage").value.trim(),
      download_url: $("productDownload").value.trim(),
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
  $("packageForm").addEventListener("submit", async e => {
    e.preventDefault();
    const productId = $("packageProduct").value;
    if (!productId) return showMessage("packageMessage", "Choose a product first.", true);
    try {
      const r = await api(`/api/products/${productId}/packages`, {
        method: "POST",
        body: JSON.stringify({
          duration: $("packageDuration").value,
          price_pkr: Number($("pricePkr").value),
          price_usd: Number($("priceUsd").value)
        })
      });
      if (!r.ok) throw new Error("Could not add package");
      showMessage("packageMessage", "Package added.");
      $("packageForm").reset();
      $("packageProduct").innerHTML = '<option value="">Choose a product</option>' +
        products.map(p => `<option value="${Number(p.id)}">${escapeHTML(p.name)}</option>`).join("");
    } catch (err) { showMessage("packageMessage", err.message, true); }
  });
  $("settingsForm").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      const r = await api("/api/settings", {
        method: "PUT",
        body: JSON.stringify({ whatsapp_number: $("whatsappNumber").value.trim() })
      });
      if (!r.ok) throw new Error("Could not save number");
      showMessage("settingsMessage", "WhatsApp number saved.");
    } catch (err) { showMessage("settingsMessage", err.message, true); }
  });
  document.querySelectorAll(".tab-btn").forEach(btn => btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach(x => x.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach(x => x.classList.add("hidden"));
    btn.classList.add("active");
    $(btn.dataset.tab).classList.remove("hidden");
  }));
}
function init() {
  $("year").textContent = new Date().getFullYear();
  setTimeout(() => $("loader").classList.add("done"), 650);
  const observer = new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting) { entry.target.classList.add("visible"); observer.unobserve(entry.target); }
  }), { threshold: .12 });
  document.querySelectorAll(".reveal").forEach(el => observer.observe(el));
  $("adminLink").addEventListener("click", e => { e.preventDefault(); showAdmin(); });
  $("adminBack").addEventListener("click", () => setView("store"));
  $("backToStore").addEventListener("click", () => setView("store"));
  $("menuToggle").addEventListener("click", () => $("menuToggle").previousElementSibling.classList.toggle("open"));
  initAdmin();
  loadProducts();
  const params = new URLSearchParams(location.search);
  if (params.has("product")) openProduct(Number(params.get("product")));
  else if (location.hash === "#admin") showAdmin();
  window.addEventListener("popstate", () => {
    const p = new URLSearchParams(location.search);
    if (p.has("product")) openProduct(Number(p.get("product")));
    else if (location.hash === "#admin") showAdmin();
    else setView("store");
  });
}
document.addEventListener("DOMContentLoaded", init);

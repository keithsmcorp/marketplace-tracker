// Marketplace Tracker: main page.
// Reads like a list of small jobs: start up, draw the list and map, handle the forms.

const $ = (id) => document.getElementById(id);

const state = {
  store: null,
  listings: [],
  settings: {},
  tag: "all",
  status: "active",
  editingId: null,
  view: "map",
};

let map, markerLayer, tripLayer, homeLayer;
const markersById = {};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function parsePrice(text) {
  if (text === null || text === undefined) return null;
  const s = String(text).trim();
  if (!s) return null;
  if (/^free$/i.test(s)) return 0;
  const n = Number(s.replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && s.match(/[0-9]/) ? n : null;
}

function fmtPrice(n) {
  if (n === null || n === undefined || n === "") return "";
  if (Number(n) === 0) return "Free";
  return "$" + Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function daysSince(dateText) {
  if (!dateText) return 0;
  const t = Date.parse(dateText.length === 10 ? dateText + "T00:00:00" : dateText);
  if (Number.isNaN(t)) return 0;
  return Math.floor((Date.now() - t) / 86_400_000);
}

// The Facebook item number makes a good ID: saving the same listing twice finds the old one.
function idFromLink(link) {
  const m = String(link || "").match(/marketplace\/item\/(\d+)/);
  return m ? m[1] : null;
}

function newId(link) {
  return idFromLink(link) || "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function staleDays() {
  return Number(state.settings.staleDays) || APP_CONFIG.defaultStaleDays;
}

// "Probably gone" is worked out, not stored: an Active listing nobody has confirmed lately.
function effectiveStatus(item) {
  const s = item.status || "Active";
  if (s === "Active" && daysSince(item.lastConfirmed || item.dateSaved) > staleDays()) return "Probably gone";
  return s;
}

function priceDrop(item) {
  if (item.price == null || item.priceSaved == null) return 0;
  return item.priceSaved > item.price ? item.priceSaved - item.price : 0;
}

function hasPlace(item) {
  return item.lat != null && item.lng != null;
}

let toastTimer;
function showToast(text, isError = false) {
  const t = $("toast");
  t.textContent = text;
  t.classList.toggle("error", isError);
  t.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), isError ? 7000 : 3000);
}

function showBanner(html) {
  $("banner").innerHTML = html;
  $("banner").classList.remove("hidden");
}
function hideBanner() { $("banner").classList.add("hidden"); }

// Run a job that talks to the sheet; explain problems in plain words.
async function run(job) {
  try {
    return await job();
  } catch (e) {
    console.error(e);
    if (e instanceof AuthError) {
      showBanner('Your Google sign-in timed out (this happens about once an hour). <button class="btn small primary" id="reconnectBtn">Reconnect</button>');
      $("reconnectBtn").onclick = async () => {
        try {
          await state.store.signIn();
          hideBanner();
          await loadEverything();
          showToast("Reconnected. Please try that again.");
          if (window.onAppReady) window.onAppReady(); // finish anything that was waiting
        } catch (err) { showToast(err.message, true); }
      };
    } else {
      showToast(e.message || String(e), true);
    }
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Start up
// ---------------------------------------------------------------------------
async function start() {
  const params = new URLSearchParams(location.search);
  const clientId = APP_CONFIG.googleClientId;
  if (!clientId || params.get("test") === "1") {
    state.store = new LocalStore();
    showBanner("<b>Test mode:</b> listings are saved in this browser only, not in a Google Sheet.");
    await enterApp();
    return;
  }

  state.store = new GoogleStore(clientId);
  if (state.store.restoreSavedToken()) {
    try {
      await enterApp();
      return;
    } catch (e) {
      console.warn("Saved sign-in did not work, asking again", e);
    }
  }
  showSignIn();
}

function showSignIn() {
  $("mainScreen").classList.add("hidden");
  $("topActions").classList.add("hidden");
  $("signinScreen").classList.remove("hidden");
  const email = state.store.lastEmail ? state.store.lastEmail() : "";
  $("signinBtn").textContent = email ? `Continue as ${email}` : "Sign in with Google";
}

$("signinBtn").addEventListener("click", async () => {
  const btn = $("signinBtn");
  btn.disabled = true;
  try {
    await state.store.signIn();
    await enterApp();
  } catch (e) {
    showToast(e.message, true);
  } finally {
    btn.disabled = false;
  }
});

async function enterApp() {
  if (state.store.mode === "google") {
    $("signinScreen").classList.add("hidden");
    showBanner("Opening your sheet…");
    await state.store.connectSheet();
    hideBanner();
  }
  $("signinScreen").classList.add("hidden");
  $("mainScreen").classList.remove("hidden");
  $("topActions").classList.remove("hidden");
  $("userName").textContent = state.store.userName;
  setupMap();
  await loadEverything();
  if (!state.settings.home) {
    showToast("Tip: set your Home in Settings (⚙) so trips start from there.");
  }
  window.appIsReady = true;
  if (window.onAppReady) window.onAppReady(); // lets intake.js save listings sent from the extension or phone
}

async function loadEverything() {
  const [settings, listings] = await run(() => Promise.all([state.store.loadSettings(), state.store.loadListings()]));
  state.settings = settings || {};
  state.listings = listings || [];
  drawHome();
  render(true);
}

// ---------------------------------------------------------------------------
// Map
// ---------------------------------------------------------------------------
function setupMap() {
  if (map) return;
  map = L.map("map", { zoomControl: true }).setView(APP_CONFIG.defaultCenter, APP_CONFIG.defaultZoom);
  L.tileLayer(APP_CONFIG.tileUrl, { maxZoom: 18, attribution: APP_CONFIG.tileAttribution }).addTo(map);
  homeLayer = L.layerGroup().addTo(map);
  tripLayer = L.layerGroup().addTo(map);
  markerLayer = L.layerGroup().addTo(map);
  setView(window.innerWidth >= 900 ? "map" : state.view);
}

function drawHome() {
  homeLayer.clearLayers();
  const h = state.settings.home;
  if (h && h.lat != null) {
    L.marker([h.lat, h.lng], {
      icon: L.divIcon({ className: "home-icon", html: "🏠", iconSize: [26, 26], iconAnchor: [13, 13] }),
      title: "Home",
      zIndexOffset: -100,
    }).bindPopup("<b>Home</b><br>" + escapeHtml(h.label)).addTo(homeLayer);
  }
}

function markerColor(item) {
  const s = effectiveStatus(item);
  if (s === "Sold / Unavailable" || s === "Archived") return "#8a939c";
  if (s === "Probably gone") return "#d97706";
  return item.tag === "Personal" ? "#2e7d4f" : "#1f5f8b";
}

function drawMarkers(items, fit) {
  markerLayer.clearLayers();
  for (const k in markersById) delete markersById[k];
  // Many listings share the same town point. Those get one numbered marker that lists them all.
  const spots = {};
  for (const item of items) {
    if (!hasPlace(item)) continue;
    const key = item.lat.toFixed(4) + "," + item.lng.toFixed(4);
    (spots[key] = spots[key] || []).push(item);
  }
  const bounds = [];
  for (const group of Object.values(spots)) {
    const first = group[0];
    const latlng = [first.lat, first.lng];
    let m;
    if (group.length === 1) {
      m = L.circleMarker(latlng, { radius: 9, color: "#fff", weight: 2, fillColor: markerColor(first), fillOpacity: 0.9 })
        .bindPopup(popupHtml(first));
    } else {
      m = L.marker(latlng, {
        icon: L.divIcon({ className: "", html: `<div class="count-pin">${group.length}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] }),
        title: `${group.length} listings`,
      }).bindPopup(group.map(popupHtml).join('<hr class="popup-hr">'), { maxHeight: 280 });
    }
    m.addTo(markerLayer);
    group.forEach((it) => { markersById[it.id] = m; });
    bounds.push(latlng);
  }
  if (fit) {
    map.invalidateSize(); // the panels above the map may have changed height
    if (Trip.to) fitTrip();
    else if (bounds.length) map.fitBounds(bounds, { padding: [30, 30], maxZoom: 12 });
    else if (state.settings.home && state.settings.home.lat != null) map.setView([state.settings.home.lat, state.settings.home.lng], 9);
  }
}

function popupHtml(item) {
  const approx = item.precision !== "address";
  const price = fmtPrice(item.price);
  return `
    <div class="popup-title">${escapeHtml(item.title)}</div>
    <div>${price ? `<b>${price}</b> · ` : ""}${escapeHtml(item.locationText)}</div>
    ${approx ? '<div class="muted small">Location is approximate (town or area)</div>' : ""}
    <div style="margin-top:6px">
      ${item.link ? `<a href="${escapeHtml(item.link)}" target="_blank" rel="noopener">Open on Facebook</a> · ` : ""}
      <a href="#" onclick="showInList('${escapeHtml(item.id)}');return false;">Details</a>
    </div>`;
}

// ---------------------------------------------------------------------------
// Which listings to show
// ---------------------------------------------------------------------------
function visibleListings() {
  let items = state.listings.filter((item) => {
    if (state.tag !== "all" && item.tag !== state.tag) return false;
    const s = effectiveStatus(item);
    if (state.status === "active") return s === "Active" || s === "Probably gone";
    if (state.status === "all") return true;
    return s === state.status;
  });

  if (Trip.active()) return Trip.filter(items);
  items.sort((a, b) => String(b.dateSaved).localeCompare(String(a.dateSaved)));
  return items;
}

function render(fit = false) {
  const items = visibleListings();
  drawMarkers(items, fit);
  drawTripOnMap();
  drawTripSummary();
  drawTripControls();
  renderList(items);
  const total = state.listings.length;
  $("countText").textContent = `${items.length} shown of ${total}`;
}

function renderList(items) {
  const list = $("list");
  if (!state.listings.length) {
    list.innerHTML = `<div class="empty">No listings yet.<br><br>
      Save one from Facebook with the <b>Save to Tracker</b> button (<a href="help.html#save-computer">computer</a>)
      or the Share menu (<a href="help.html#save-phone">phone</a>), or tap <b>+ Add</b> to type one in.<br><br>
      First time here? <a href="help.html">See the short setup steps</a>.</div>`;
    return;
  }
  if (!items.length) {
    list.innerHTML = Trip.active()
      ? (Trip.busy ? `<div class="empty">Working out drive times…</div>`
        : `<div class="empty">No listings within ${Trip.limit()} ${Trip.unit} for this trip.<br>Try a bigger number.</div>`)
      : `<div class="empty">Nothing matches these filters.</div>`;
    return;
  }
  list.innerHTML = items.map(cardHtml).join("");
}

function cardHtml(item) {
  const s = effectiveStatus(item);
  const drop = priceDrop(item);
  const photo = item.photo
    ? `<img src="${escapeHtml(item.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.outerHTML='<div class=&quot;noimg&quot;>📦</div>'">`
    : `<div class="noimg">📦</div>`;
  let statusChip = "";
  if (s === "Probably gone") statusChip = `<span class="chip status-gone" title="Not confirmed for ${staleDays()}+ days">Probably gone, check before driving</span>`;
  else if (s === "Sold / Unavailable") statusChip = `<span class="chip status-sold">Sold / Unavailable</span>`;
  else if (s === "Archived") statusChip = `<span class="chip status-archived">Archived</span>`;
  const approx = item.precision !== "address" ? " (approx.)" : "";
  const where = hasPlace(item)
    ? escapeHtml(item.locationText) + approx
    : `${escapeHtml(item.locationText) || "No town"} <span style="color:var(--red)">· not on map, edit to pick the town</span>`;
  const tripLine = Trip.active() ? Trip.describe(item) : "";
  const dist = tripLine ? `<div class="card-line">${tripLine}</div>` : "";
  return `
    <div class="card" id="card-${escapeHtml(item.id)}">
      ${photo}
      <div class="card-body">
        <p class="card-title">${escapeHtml(item.title)}</p>
        <div class="card-line"><span class="card-price">${fmtPrice(item.price)}</span>
          ${drop ? `<span class="chip drop">Dropped ${fmtPrice(drop)} since you saved it</span>` : ""}</div>
        <div class="card-line">📍 ${where}</div>
        ${dist}
        <div class="card-line"><span class="chip ${escapeHtml(item.tag)}">${escapeHtml(item.tag || "No tag")}</span>${statusChip}</div>
        ${item.notes ? `<div class="card-notes">${escapeHtml(item.notes)}</div>` : ""}
        <div class="card-actions">
          ${item.link ? `<a class="btn small primary" href="${escapeHtml(item.link)}" target="_blank" rel="noopener">Open on Facebook</a>` : ""}
          ${hasPlace(item) ? `<button class="btn small" onclick="showOnMap('${escapeHtml(item.id)}')">Map</button>` : ""}
          <button class="btn small" onclick="openEditForm('${escapeHtml(item.id)}')">Edit</button>
        </div>
      </div>
    </div>`;
}

function showOnMap(id) {
  const m = markersById[id];
  if (!m) return;
  if (window.innerWidth < 900) setView("map");
  map.setView(m.getLatLng(), Math.max(map.getZoom(), 11));
  m.openPopup();
}

function showInList(id) {
  if (window.innerWidth < 900) setView("list");
  const card = document.getElementById("card-" + id);
  if (!card) return;
  card.scrollIntoView({ behavior: "smooth", block: "center" });
  card.classList.add("highlight");
  setTimeout(() => card.classList.remove("highlight"), 2000);
}

function setView(v) {
  state.view = v;
  const content = $("content");
  content.classList.toggle("show-map", v === "map");
  content.classList.toggle("show-list", v === "list");
  document.querySelectorAll("#viewTabs button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
  if (map) map.invalidateSize();
}

// ---------------------------------------------------------------------------
// Filters and trip search
// ---------------------------------------------------------------------------
document.querySelectorAll("#viewTabs button").forEach((b) => b.addEventListener("click", () => setView(b.dataset.v)));

document.querySelectorAll("#tagFilter button").forEach((b) =>
  b.addEventListener("click", () => {
    state.tag = b.dataset.v;
    document.querySelectorAll("#tagFilter button").forEach((x) => x.classList.toggle("on", x === b));
    render();
  })
);
$("statusFilter").addEventListener("change", (e) => { state.status = e.target.value; render(); });

// Trip search controls live in trip.js.

// Call after a listing is added or changed, so trip search includes it (its town may have changed).
function listingChanged(item) {
  if (Trip.cache) {
    delete Trip.cache.miles[item.id];
    delete Trip.cache.minutes[item.id];
  }
  if (Trip.active()) Trip.compute();
}

// ---------------------------------------------------------------------------
// Add / edit a listing
// ---------------------------------------------------------------------------
const form = $("listingForm");
const dialog = $("listingDialog");
let pickedPlace = null; // place chosen from the town dropdown

attachPlaceSearch(form.locationText, (place) => {
  pickedPlace = place;
  $("locationNote").textContent = place.precision === "town" ? "Shown on the map at the middle of this town (approximate)." : "";
}, () => state.settings.home, "town");
form.locationText.addEventListener("input", () => { pickedPlace = null; });

// prefill: optional values from Facebook (extension or phone share)
function openAddForm(prefill = {}) {
  state.editingId = null;
  pickedPlace = null;
  form.reset();
  dialog.classList.remove("editing");
  $("listingDialogTitle").textContent = prefill.fromShare ? "Save shared listing" : "Add a listing";
  $("locationNote").textContent = prefill.fromShare ? "Type the town shown on the listing, then pick it from the list." : "";
  form.title.required = !prefill.fromShare; // a shared link may come without a title
  form.link.value = prefill.link || "";
  form.title.value = prefill.title || "";
  form.price.value = prefill.price != null ? prefill.price : "";
  form.locationText.value = prefill.locationText || "";
  form.photo.value = prefill.photo || "";
  form.tag.value = prefill.tag || "Resale";
  form.notes.value = prefill.notes || "";
  form.dataset.source = prefill.source || "manual";
  dialog.showModal();
  const first = prefill.fromShare || prefill.title
    ? (prefill.locationText ? form.notes : form.locationText)
    : (form.link.value ? form.title : form.link);
  first.focus();
}

function openEditForm(id) {
  const item = state.listings.find((x) => x.id === id);
  if (!item) return;
  state.editingId = id;
  pickedPlace = null;
  form.reset();
  form.title.required = true;
  dialog.classList.add("editing");
  $("listingDialogTitle").textContent = "Edit listing";
  $("locationNote").textContent = hasPlace(item) ? "" : "Not on the map yet. Pick the town from the list.";
  form.link.value = item.link;
  form.title.value = item.title;
  form.price.value = item.price ?? "";
  form.priceSaved.value = item.priceSaved ?? "";
  form.locationText.value = item.locationText;
  form.photo.value = item.photo;
  form.tag.value = item.tag || "Resale";
  form.notes.value = item.notes;
  form.status.value = ["Active", "Sold / Unavailable", "Archived"].includes(item.status) ? item.status : "Active";
  dialog.showModal();
}

$("addBtn").addEventListener("click", () => openAddForm());
$("listingCancel").addEventListener("click", () => dialog.close());

// Work out where a listing is: the place picked from the list, or the best match for what was typed.
async function resolvePlace(text, existing) {
  if (pickedPlace) return pickedPlace;
  return placeForText(text, existing);
}

// Best map match for a town typed or read from Facebook (reuses the old one if unchanged).
async function placeForText(text, existing) {
  if (!text) return null;
  if (existing && existing.locationText === text && hasPlace(existing)) {
    return { label: existing.locationText, lat: existing.lat, lng: existing.lng, precision: existing.precision };
  }
  try {
    const results = await Geo.searchPlaces(text, state.settings.home, "town");
    return results[0] || null;
  } catch {
    return null;
  }
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const saveBtn = $("listingSave");
  saveBtn.disabled = true;
  try {
    const existing = state.editingId ? state.listings.find((x) => x.id === state.editingId) : null;
    const text = form.locationText.value.trim();
    const place = await resolvePlace(text, existing);
    const price = parsePrice(form.price.value);
    const item = existing ? { ...existing } : {
      id: newId(form.link.value),
      dateSaved: today(),
      priceSaved: price,
      status: "Active",
      lastConfirmed: today(),
      source: form.dataset.source || "manual",
    };
    item.link = form.link.value.trim();
    item.title = form.title.value.trim() || "Listing saved from phone";
    item.price = price;
    item.tag = form.tag.value;
    item.notes = form.notes.value.trim();
    item.photo = form.photo.value.trim();
    item.locationText = place ? place.label : text; // show the town it was actually placed at
    item.lat = place ? place.lat : null;
    item.lng = place ? place.lng : null;
    item.precision = place ? place.precision : "";
    if (existing) {
      item.status = form.status.value;
      item.priceSaved = parsePrice(form.priceSaved.value);
    }

    // Same Facebook listing saved before? Update it instead of adding a copy.
    const twin = !existing && state.listings.find((x) => x.id === item.id);
    if (twin) {
      const merged = { ...twin, ...item, dateSaved: twin.dateSaved, priceSaved: twin.priceSaved, status: "Active", lastConfirmed: today() };
      await run(() => state.store.updateListing(merged));
      Object.assign(twin, merged);
      showToast("You'd already saved this one. Updated it.");
    } else if (existing) {
      await run(() => state.store.updateListing(item));
      Object.assign(existing, item);
      showToast("Saved");
    } else {
      await run(() => state.store.addListing(item));
      state.listings.push(item);
      showToast(place ? "Saved" : "Saved, but the town wasn't found, so it's not on the map. Edit it to pick the town.", !place);
    }
    dialog.close();
    render();
    listingChanged(twin || item);
    if (place && !existing && !Trip.active()) showOnMap(item.id);
  } catch (err) {
    // run() already showed the message
  } finally {
    saveBtn.disabled = false;
  }
});

$("deleteBtn").addEventListener("click", async () => {
  const item = state.listings.find((x) => x.id === state.editingId);
  if (!item) return;
  if (!confirm(`Delete "${item.title}"?\n\nTip: to keep it but hide it, set Status to Archived instead.`)) return;
  try {
    await run(() => state.store.deleteListing(item.id));
    state.listings = state.listings.filter((x) => x.id !== item.id);
    dialog.close();
    render();
    showToast("Deleted");
  } catch { /* shown already */ }
});

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
const sForm = $("settingsForm");
const sDialog = $("settingsDialog");
let pickedHome = null;

attachPlaceSearch(sForm.home, (place) => { pickedHome = place; }, () => state.settings.home, "address");
sForm.home.addEventListener("input", () => { pickedHome = null; });

$("settingsBtn").addEventListener("click", () => {
  pickedHome = null;
  sForm.home.value = state.settings.home ? state.settings.home.label : "";
  sForm.staleDays.value = staleDays();
  const url = state.store.sheetUrl();
  $("sheetLinkRow").innerHTML = url
    ? `Your listings are in <a href="${url}" target="_blank" rel="noopener">this Google Sheet</a>. You can look at it, but it's best to make changes here.`
    : "Test mode: nothing is saved to Google.";
  $("signOutBtn").classList.toggle("hidden", state.store.mode !== "google");
  sDialog.showModal();
});
$("settingsCancel").addEventListener("click", () => sDialog.close());

sForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const next = { ...state.settings };
  const homeText = sForm.home.value.trim();
  if (!homeText) {
    delete next.home;
  } else if (pickedHome) {
    next.home = { label: pickedHome.label, lat: pickedHome.lat, lng: pickedHome.lng };
  } else if (!state.settings.home || state.settings.home.label !== homeText) {
    const results = await Geo.searchPlaces(homeText, null, "address").catch(() => []);
    if (!results.length) { showToast("Couldn't find that place. Try typing your town and picking it from the list.", true); return; }
    next.home = { label: results[0].label, lat: results[0].lat, lng: results[0].lng };
  }
  const days = Number(sForm.staleDays.value);
  next.staleDays = days > 0 ? Math.round(days) : APP_CONFIG.defaultStaleDays;
  try {
    await run(() => state.store.saveSettings(next));
    state.settings = next;
    sDialog.close();
    drawHome();
    render(true);
    if (Trip.active()) Trip.compute(); // Home may be the trip's starting point
    showToast("Settings saved");
  } catch { /* shown already */ }
});

$("signOutBtn").addEventListener("click", () => {
  if (!confirm("Sign out of Marketplace Tracker on this device?")) return;
  state.store.signOut();
  location.reload();
});

// The app starts from main.js, which loads last so every part is ready first.

// The popup that opens when "Save to Tracker" is clicked.
//
// 1. Read the Facebook listing that's open in the current tab.
// 2. If everything was found, save right away (one click). Tag and note can be changed after.
// 3. If something is missing, show the form filled with what was found so it can be finished by hand.

var $ = function (id) { return document.getElementById(id); };
var page = null;     // what was read from the page
var savedId = null;  // set once the listing is saved
var tag = "Resale";

function show(id, on) { $(id).classList.toggle("hidden", !on); }

function setMessage(text, kind) {
  var m = $("message");
  m.textContent = text;
  m.className = "message" + (kind ? " " + kind : "");
  show("message", !!text);
}

function setTag(v) {
  tag = v;
  document.querySelectorAll("#tagSeg button").forEach(function (b) { b.classList.toggle("on", b.dataset.v === v); });
}

function send(mt, payload) {
  return new Promise(function (resolve) {
    chrome.runtime.sendMessage({ mt: mt, payload: payload }, function (result) {
      if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
      else resolve(result || { ok: false, error: "No answer." });
    });
  });
}

function fillForm(p) {
  $("title").value = p.title || "";
  $("price").value = p.priceText || "";
  $("town").value = p.locationText || "";
  $("title").classList.toggle("missing", !p.title);
  $("town").classList.toggle("missing", !p.locationText);
}

function showSaved(result) {
  savedId = result.id;
  $("savedText").textContent = result.action === "updated" ? "Already saved, updated it" : "Saved";
  var sub = (result.title || "") + (result.locationText ? " · " + result.locationText : "");
  if (!result.placed) sub += " (town not found on the map; fix it in the app)";
  $("savedSub").textContent = sub;
  show("saved", true);
  show("form", true);
  show("detailFields", false);
  $("saveBtn").textContent = "Update tag and note";
  $("saveBtn").disabled = true;
  setMessage("");
}

function handleResult(result) {
  if (result.ok) { showSaved(result); return; }
  if (result.needSignIn) {
    setMessage("Almost done: sign in to Marketplace Tracker in the tab that just opened. This listing saves as soon as you do.", "warn");
    show("form", false);
    return;
  }
  setMessage("Couldn't save: " + (result.error || "unknown problem") + " You can try again.", "error");
  show("form", true);
  show("detailFields", !savedId);
  $("saveBtn").disabled = false;
}

function payloadFromForm() {
  return {
    id: page.id,
    link: page.link,
    photo: page.photo,
    title: $("title").value.trim(),
    priceText: $("price").value.trim(),
    locationText: $("town").value.trim(),
    tag: tag,
    notes: $("note").value.trim(),
    source: "computer",
  };
}

async function save(payload) {
  setMessage("Saving…");
  $("saveBtn").disabled = true;
  chrome.storage.local.set({ lastTag: tag });
  handleResult(await send("save", payload));
}

$("form").addEventListener("submit", async function (e) {
  e.preventDefault();
  if (savedId) {
    setMessage("Updating…");
    $("saveBtn").disabled = true;
    chrome.storage.local.set({ lastTag: tag });
    var r = await send("update", { id: savedId, tag: tag, notes: $("note").value.trim() });
    if (r.ok) setMessage("Updated ✓");
    else handleResult(r);
    return;
  }
  if (!$("title").value.trim() || !$("town").value.trim()) {
    setMessage("Please fill in the title and the town.", "warn");
    return;
  }
  await save(payloadFromForm());
});

document.querySelectorAll("#tagSeg button").forEach(function (b) {
  b.addEventListener("click", function () {
    setTag(b.dataset.v);
    if (savedId) $("saveBtn").disabled = false;
  });
});
$("note").addEventListener("input", function () { if (savedId) $("saveBtn").disabled = false; });

$("openApp").addEventListener("click", async function (e) {
  e.preventDefault();
  var tabs = await chrome.tabs.query({ url: EXT_CONFIG.appTabPatterns });
  if (tabs[0]) {
    chrome.tabs.update(tabs[0].id, { active: true });
    chrome.windows.update(tabs[0].windowId, { focused: true });
  } else {
    chrome.tabs.create({ url: EXT_CONFIG.appUrl });
  }
  window.close();
});

async function start() {
  var stored = await chrome.storage.local.get("lastTag");
  setTag(stored.lastTag || "Resale");

  var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  var tab = tabs[0];
  var url = (tab && tab.url) || "";
  if (!/facebook\.com\/marketplace\/item\//.test(url)) {
    if (/facebook\.com\//.test(url)) await trySync(tab); // maybe the Saved items page
    else setMessage("Open a listing on Facebook Marketplace, then click Save to Tracker.");
    return;
  }

  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["selectors.js", "reader.js"] });
    var res = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: function () { return readListingPage(document, location.href); },
    });
    page = res[0].result;
  } catch (err) {
    page = null;
  }

  if (!page) {
    page = { id: "", link: url.split("?")[0], photo: "", missing: ["title", "priceText", "locationText"] };
  }
  fillForm(page);

  if (page.title && page.locationText) {
    await save(payloadFromForm()); // everything found: one click is enough
  } else {
    setMessage("Couldn't read everything on this page (Facebook may have changed its layout). Fill in the blanks and click Save.", "warn");
    show("form", true);
    show("detailFields", true);
    $("saveBtn").disabled = false;
  }
}

// ---- Sync from the Saved items page -------------------------------------------
// Reads the person's Saved list and updates the tracker: sold listings, new prices,
// and "last confirmed" for listings still for sale.
async function trySync(tab) {
  var items = [];
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["selectors.js", "saved-reader.js"] });
    var res = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: function () { return readSavedPage(document); },
    });
    items = res[0].result || [];
  } catch (err) {
    items = [];
  }
  if (!items.length) {
    setMessage("Open a listing to save it, or open your Saved items on Facebook (Marketplace > You > Saved) to update sold listings and prices.");
    return;
  }
  setMessage("Checking " + items.length + " saved listings against your tracker…");
  var r = await send("sync", { items: items });
  if (!r.ok) { handleResult(r); return; }
  showSyncResult(r);
}

function showSyncResult(r) {
  var lines = [];
  lines.push("Checked " + r.checked + " saved listing" + (r.checked === 1 ? "" : "s") + ". " + r.matched + " are in your tracker.");
  if (r.sold.length) lines.push("Marked sold: " + r.sold.join(", "));
  r.priceChanges.forEach(function (p) { lines.push("Price " + (p.to < p.from ? "drop" : "change") + ": " + p.title + " $" + p.from + " → $" + p.to); });
  if (r.back.length) lines.push("For sale again: " + r.back.join(", "));
  if (r.confirmed) lines.push(r.confirmed + " confirmed still for sale.");
  if (r.notTracked) lines.push(r.notTracked + " saved on Facebook but not in your tracker (open one and click Save to Tracker to add it).");
  lines.push("Tip: scroll to the bottom of the Saved list first so every item loads.");
  setMessage("");
  var box = $("message");
  box.innerHTML = "";
  var h = document.createElement("div");
  h.className = "saved-title";
  h.innerHTML = '<span class="tick">✓</span> Tracker updated';
  box.appendChild(h);
  var ul = document.createElement("ul");
  lines.forEach(function (t) { var li = document.createElement("li"); li.textContent = t; ul.appendChild(li); });
  box.appendChild(ul);
  box.className = "message";
  show("message", true);
}

start();

// Takes in listings sent from outside this page and saves them:
//   - the Chrome extension ("Save to Tracker"), through its bridge in this tab
//   - (later) the phone's Share menu
//
// Messages from the extension arrive as window messages:
//   { mt: "to-app", reqId, kind: "save" | "update" | "sync", payload }
// and get one answer each:
//   { mt: "from-app", reqId, result: { ok, ... } }

(function () {
  const queue = [];   // messages waiting for sign-in or for the app to finish loading
  let ready = !!window.appIsReady; // app.js may have finished starting before this file loaded

  function reply(msg, result) {
    if (msg.answered) return;
    msg.answered = true;
    window.postMessage({ mt: "from-app", reqId: msg.reqId, result }, location.origin);
  }

  function signInShowing() {
    return !document.getElementById("signinScreen").classList.contains("hidden");
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data) return;
    if (e.data.mt === "bridge-hello") sayHello();
    if (e.data.mt === "to-app") receive({ ...e.data });
  });

  function sayHello() { window.postMessage({ mt: "app-hello" }, location.origin); }
  sayHello();

  function receive(msg) {
    if (ready) { handle(msg); return; }
    queue.push(msg);
    // Still starting up? Give it a few seconds before asking for a sign-in.
    setTimeout(() => {
      if (!ready && signInShowing()) {
        reply(msg, { ok: false, needSignIn: true });
        const title = msg.payload && msg.payload.title;
        showBanner(`Sign in to finish saving${title ? ` "<b>${escapeHtml(title)}</b>"` : ""}.`);
      }
    }, 4000);
  }

  // ---- Phone Share menu ------------------------------------------------------
  // Android opens the app as  ./?title=...&text=...&url=...  (see share_target in manifest.webmanifest).
  // Facebook usually puts the link in "text", sometimes with the listing title around it.
  let shared = readShared();
  if (shared) {
    // Tidy the address bar (the shared data is kept above). Keep other settings like ?test=1.
    const q = new URLSearchParams(location.search);
    ["title", "text", "url"].forEach((k) => q.delete(k));
    history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : ""));
  }

  function readShared() {
    const q = new URLSearchParams(location.search);
    const title = (q.get("title") || "").trim();
    const text = (q.get("text") || "").trim();
    const url = (q.get("url") || "").trim();
    if (!title && !text && !url) return null;
    const all = [url, text, title].join(" ");
    const link = (all.match(/https?:\/\/\S+/) || [""])[0].replace(/[),.]+$/, "");
    // Leftover words (not the link, not Facebook's boilerplate) are probably the listing title.
    let words = [title, text]
      .map((s) => s.replace(/https?:\/\/\S+/g, "").replace(/\s*[|·-]?\s*Facebook( Marketplace)?\s*$/i, "").trim())
      .filter((s) => s && !/^(marketplace|facebook)$/i.test(s));
    const priceMatch = all.match(/\$\s?[\d,]+(\.\d{2})?/);
    let guessTitle = words[0] || "";
    if (priceMatch) guessTitle = guessTitle.replace(priceMatch[0], "").replace(/\s*[-–·|]\s*$/, "").trim();
    return { link: cleanLink(link), title: guessTitle, price: priceMatch ? parsePrice(priceMatch[0]) : null };
  }

  // Keep Facebook links short: drop tracking bits after "?" for listing links.
  function cleanLink(link) {
    const id = idFromLink(link);
    return id ? `https://www.facebook.com/marketplace/item/${id}/` : link;
  }

  function openShared() {
    if (!shared) return;
    const s = shared;
    shared = null;
    const id = idFromLink(s.link);
    const existing = id && state.listings.find((x) => x.id === id);
    if (existing) {
      showToast("You've already saved this one.");
      openEditForm(existing.id);
      return;
    }
    openAddForm({ link: s.link, title: s.title, price: s.price, source: "phone", fromShare: true });
  }

  // Called by app.js when the sheet is connected (and again after a Reconnect).
  window.onAppReady = () => {
    ready = true;
    const waiting = queue.splice(0);
    waiting.forEach(handle);
    openShared();
  };
  if (ready) setTimeout(openShared, 0);

  async function handle(msg) {
    try {
      let result;
      if (msg.kind === "save") result = await saveIncoming(msg.payload);
      else if (msg.kind === "update") result = await updateIncoming(msg.payload);
      else if (msg.kind === "sync" && window.syncIncoming) result = await window.syncIncoming(msg.payload);
      else result = { ok: false, error: "Unknown request: " + msg.kind };
      reply(msg, result);
    } catch (e) {
      if (e instanceof AuthError) {
        queue.push(msg); // try again after Reconnect
        ready = false;
        reply(msg, { ok: false, needSignIn: true });
      } else {
        reply(msg, { ok: false, error: e.message || String(e) });
      }
    }
  }

  // Save a listing read from Facebook. Same listing saved before? Update it instead.
  async function saveIncoming(p) {
    const id = p.id || idFromLink(p.link) || newId(p.link);
    const existing = state.listings.find((x) => x.id === id);
    const price = p.price != null ? Number(p.price) : parsePrice(p.priceText);
    const place = await placeForText((p.locationText || "").trim(), existing);
    const t = today();

    let item;
    if (existing) {
      item = { ...existing };
      if (p.title) item.title = p.title;
      if (price != null) item.price = price; // "Price when saved" stays, so a drop shows
      if (p.photo) item.photo = p.photo;
      if (p.link) item.link = p.link;
      if (p.tag) item.tag = p.tag;
      if (p.notes) item.notes = p.notes;
      if (place) {
        item.locationText = place.label; item.lat = place.lat; item.lng = place.lng; item.precision = place.precision;
      }
      item.status = "Active"; // saved again, so it's still up
      item.lastConfirmed = t;
      await run(() => state.store.updateListing(item));
      Object.assign(existing, item);
    } else {
      item = {
        id,
        dateSaved: t,
        title: p.title || "(no title)",
        price,
        priceSaved: price,
        locationText: place ? place.label : (p.locationText || ""),
        lat: place ? place.lat : null,
        lng: place ? place.lng : null,
        precision: place ? place.precision : "",
        link: p.link || "",
        photo: p.photo || "",
        tag: p.tag || "Resale",
        notes: p.notes || "",
        status: "Active",
        lastConfirmed: t,
        source: p.source || "computer",
      };
      await run(() => state.store.addListing(item));
      state.listings.push(item);
    }
    hideBanner();
    render();
    listingChanged(item);
    showToast(`${existing ? "Updated" : "Saved"}: ${item.title}`);
    return {
      ok: true, id: item.id, action: existing ? "updated" : "added",
      title: item.title, locationText: item.locationText, placed: hasPlace(item),
    };
  }

  // Sync from Facebook's Saved items page (sent by the extension).
  // Each item: { id, status: "sold" | "pending" | "active", price, oldPrice, title, town }
  // - sold on Facebook        -> Sold / Unavailable
  // - still for sale          -> Last confirmed = today (clears "Probably gone"); back to Active if it was Sold
  // - different price         -> Current price updated ("Price when saved" stays, so a drop badge shows)
  // Archived listings are left alone. Saved items not in the tracker are only counted.
  window.syncIncoming = async function (p) {
    const items = (p && p.items) || [];
    const t = today();
    const result = { ok: true, checked: items.length, matched: 0, sold: [], priceChanges: [], back: [], confirmed: 0, notTracked: 0 };
    const changed = [];
    for (const s of items) {
      const it = state.listings.find((x) => x.id === s.id);
      if (!it) { result.notTracked++; continue; }
      result.matched++;
      if (it.status === "Archived") continue;
      const next = { ...it };
      if (s.status === "sold") {
        if (it.status !== "Sold / Unavailable") { next.status = "Sold / Unavailable"; result.sold.push(it.title); }
      } else {
        if (it.status === "Sold / Unavailable") { next.status = "Active"; result.back.push(it.title); }
        next.lastConfirmed = t;
        result.confirmed++;
        if (s.price != null && s.price !== it.price) {
          if (it.price != null) result.priceChanges.push({ title: it.title, from: it.price, to: s.price });
          next.price = s.price;
          if (next.priceSaved == null) next.priceSaved = s.oldPrice != null ? s.oldPrice : s.price;
        }
      }
      // Fill in a title a phone save may have left blank.
      if (s.title && (!it.title || it.title === "Listing saved from phone")) next.title = s.title;
      if (JSON.stringify(next) !== JSON.stringify(it)) changed.push(next);
    }
    if (changed.length) await run(() => state.store.updateMany(changed));
    changed.forEach((n) => Object.assign(state.listings.find((x) => x.id === n.id), n));
    render();
    const bits = [];
    if (result.sold.length) bits.push(`${result.sold.length} sold`);
    if (result.priceChanges.length) bits.push(`${result.priceChanges.length} price change${result.priceChanges.length === 1 ? "" : "s"}`);
    bits.push(`${result.confirmed} still for sale`);
    showToast("Synced from Facebook Saved: " + bits.join(", "));
    result.updated = changed.length;
    return result;
  };

  // Change the tag and note of a listing just saved (from the extension popup).
  async function updateIncoming(p) {
    const existing = state.listings.find((x) => x.id === p.id);
    if (!existing) return { ok: false, error: "That listing isn't in the tracker." };
    const item = { ...existing };
    if (p.tag) item.tag = p.tag;
    if (p.notes !== undefined) item.notes = p.notes;
    await run(() => state.store.updateListing(item));
    Object.assign(existing, item);
    render();
    return { ok: true, id: item.id };
  }
})();

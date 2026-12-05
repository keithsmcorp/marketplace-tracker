// Everything to do with places and distances. All map services are called from this
// file only, so switching providers later means changing just this file.
//
// Place search: Photon (photon.komoot.io), free, OpenStreetMap data, no key.
// Routing:      OSRM demo server, free, no key (used in route search).

const Geo = {
  // Straight-line distance in miles between two {lat, lng} points.
  milesBetween(a, b) {
    const R = 3958.8; // Earth radius in miles
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  },

  // Search for towns or addresses. Returns a list of
  // { label, lat, lng, precision } where precision is "town" (approximate) or "address".
  // near: optional {lat, lng} to rank nearby places first (e.g. Home).
  // kind: "any" (towns, addresses, businesses), "address" (towns and street addresses), "town" (towns only)
  async searchPlaces(text, near, kind = "any") {
    text = (text || "").trim();
    if (text.length < 2) return [];
    const params = new URLSearchParams({ q: text, limit: "8", lang: "en" });
    const layers = { town: ["city", "district", "locality"], address: ["city", "district", "locality", "street", "house"] }[kind];
    if (layers) layers.forEach((l) => params.append("layer", l));
    if (!near || near.lat == null) near = { lat: APP_CONFIG.defaultCenter[0], lng: APP_CONFIG.defaultCenter[1] };
    if (near && near.lat != null) {
      params.set("lat", near.lat);
      params.set("lon", near.lng);
    }
    const res = await fetch(APP_CONFIG.placeSearchUrl + "?" + params.toString());
    if (!res.ok) throw new Error("Place search is not answering right now. Try again in a minute.");
    const data = await res.json();
    const seen = new Set();
    const out = [];
    for (const f of data.features || []) {
      const p = f.properties || {};
      // US only, to keep the list short and relevant.
      if (p.countrycode && p.countrycode !== "US") continue;
      const label = Geo.placeLabel(p);
      if (!label || seen.has(label)) continue;
      seen.add(label);
      const [lng, lat] = f.geometry.coordinates;
      const isAddress = p.osm_key === "building" || p.type === "house" || p.type === "street" || !!p.housenumber;
      out.push({ label, lat, lng, precision: isAddress ? "address" : "town" });
    }
    return out;
  },

  // ---- Driving (OSRM) -------------------------------------------------------
  _coord(p) { return Number(p.lng).toFixed(5) + "," + Number(p.lat).toFixed(5); },

  async _osrm(path) {
    let res;
    try {
      res = await fetch(APP_CONFIG.routingUrl + path);
    } catch {
      throw new Error("The free route service isn't answering. Check the internet connection, or try again in a minute.");
    }
    if (res.status === 429) throw new Error("The free route service is busy. Wait a minute and try again.");
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.code !== "Ok") {
      if (data.code === "NoRoute") throw new Error("Couldn't find a driving route between those places.");
      throw new Error("The free route service had a problem (" + (data.message || res.status) + "). Try again in a minute.");
    }
    return data;
  },

  // Driving route from a to b. Returns { line: [[lat, lng], ...], minutes, miles }.
  async route(a, b) {
    const data = await Geo._osrm(`/route/v1/driving/${Geo._coord(a)};${Geo._coord(b)}?overview=full&geometries=geojson`);
    const r = data.routes[0];
    return {
      line: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      minutes: r.duration / 60,
      miles: r.distance / 1609.34,
    };
  },

  // Drive times in minutes. For each point: minutes from `start` to it, and from it to `end`.
  // Either start or end can be null. Unreachable points get Infinity.
  async driveTimes(start, end, points) {
    const fromStart = [], toEnd = [];
    const size = APP_CONFIG.maxPerRequest;
    for (let i = 0; i < points.length; i += size) {
      const chunk = points.slice(i, i + size);
      const coords = [];
      if (start) coords.push(start);
      if (end) coords.push(end);
      const first = coords.length; // index of the first listing in coords
      chunk.forEach((p) => coords.push(p));
      const idx = chunk.map((_, k) => first + k);
      const sources = start ? [0, ...idx] : idx;
      const dests = end ? [start ? 1 : 0, ...idx] : idx;
      const data = await Geo._osrm(`/table/v1/driving/${coords.map(Geo._coord).join(";")}?sources=${sources.join(";")}&destinations=${dests.join(";")}`);
      const d = data.durations; // seconds, d[source row][destination column]
      const toMin = (s) => (s === null || s === undefined ? Infinity : s / 60);
      chunk.forEach((_, k) => {
        if (start) fromStart.push(toMin(d[0][(end ? 1 : 0) + k]));
        if (end) toEnd.push(toMin(d[(start ? 1 : 0) + k][0]));
      });
    }
    return { fromStart, toEnd };
  },

  // Shortest straight-line distance in miles from a point to a route line, and how far along
  // the route (0..1) that closest spot is (used to list stops in driving order).
  milesToLine(p, line) {
    const latScale = 69.0; // miles per degree of latitude
    const lngScale = 69.0 * Math.cos((p.lat * Math.PI) / 180);
    const px = p.lng * lngScale, py = p.lat * latScale;
    let best = Infinity, bestIndex = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const ax = line[i][1] * lngScale, ay = line[i][0] * latScale;
      const bx = line[i + 1][1] * lngScale, by = line[i + 1][0] * latScale;
      const dx = bx - ax, dy = by - ay;
      const len2 = dx * dx + dy * dy;
      let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const cx = ax + t * dx - px, cy = ay + t * dy - py;
      const dist = Math.sqrt(cx * cx + cy * cy);
      if (dist < best) { best = dist; bestIndex = i; }
    }
    return { miles: best, along: line.length > 1 ? bestIndex / (line.length - 1) : 0 };
  },

  placeLabel(p) {
    const state = Geo.stateAbbrev(p.state);
    let first;
    if (p.housenumber && p.street) {
      first = `${p.housenumber} ${p.street}, ${p.city || p.town || p.village || p.county || ""}`;
      if (p.name && p.name !== p.street) first = `${p.name}, ${first}`; // a business, e.g. "Meijer, 1000 ..."
    }
    else if (p.type === "street") first = `${p.name}, ${p.city || p.town || p.village || p.county || ""}`;
    else if (p.type === "county") first = p.name;
    else first = p.name || p.city;
    if (!first) return "";
    first = first.replace(/,\s*$/, "");
    return state ? `${first}, ${state}` : first;
  },

  stateAbbrev(name) {
    if (!name) return "";
    const map = {
      Alabama: "AL", Alaska: "AK", Arizona: "AZ", Arkansas: "AR", California: "CA", Colorado: "CO",
      Connecticut: "CT", Delaware: "DE", Florida: "FL", Georgia: "GA", Hawaii: "HI", Idaho: "ID",
      Illinois: "IL", Indiana: "IN", Iowa: "IA", Kansas: "KS", Kentucky: "KY", Louisiana: "LA",
      Maine: "ME", Maryland: "MD", Massachusetts: "MA", Michigan: "MI", Minnesota: "MN",
      Mississippi: "MS", Missouri: "MO", Montana: "MT", Nebraska: "NE", Nevada: "NV",
      "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY",
      "North Carolina": "NC", "North Dakota": "ND", Ohio: "OH", Oklahoma: "OK", Oregon: "OR",
      Pennsylvania: "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD",
      Tennessee: "TN", Texas: "TX", Utah: "UT", Vermont: "VT", Virginia: "VA", Washington: "WA",
      "West Virginia": "WV", Wisconsin: "WI", Wyoming: "WY",
    };
    return map[name] || name;
  },
};

// Hook a text box up to place search with a dropdown of suggestions.
// onPick({label, lat, lng, precision}) is called when a suggestion is chosen.
// getNear() returns {lat, lng} to rank results near (or null).
function attachPlaceSearch(input, onPick, getNear, kind = "any") {
  const wrap = document.createElement("div");
  wrap.className = "place-wrap";
  input.parentNode.insertBefore(wrap, input);
  wrap.appendChild(input);
  const list = document.createElement("ul");
  list.className = "place-list hidden";
  wrap.appendChild(list);
  input.setAttribute("autocomplete", "off");

  let timer = null;
  let lastQuery = "";
  let results = [];
  let active = -1;

  function close() { list.classList.add("hidden"); active = -1; }

  function render() {
    list.innerHTML = "";
    if (!results.length) { close(); return; }
    results.forEach((r, i) => {
      const li = document.createElement("li");
      li.textContent = r.label;
      if (i === active) li.className = "active";
      li.addEventListener("mousedown", (e) => { e.preventDefault(); pick(i); });
      list.appendChild(li);
    });
    list.classList.remove("hidden");
  }

  function pick(i) {
    const r = results[i];
    if (!r) return;
    input.value = r.label;
    input.dataset.picked = JSON.stringify(r);
    close();
    onPick(r);
  }

  input.addEventListener("input", () => {
    delete input.dataset.picked;
    clearTimeout(timer);
    const q = input.value;
    timer = setTimeout(async () => {
      if (q === lastQuery) return;
      lastQuery = q;
      try {
        results = await Geo.searchPlaces(q, getNear ? getNear() : null, kind);
      } catch (e) {
        results = [];
        showToast(e.message, true);
      }
      if (input.value === q) { active = -1; render(); }
    }, 350); // wait until typing pauses, to be polite to the free service
  });
  input.addEventListener("keydown", (e) => {
    if (list.classList.contains("hidden")) return;
    if (e.key === "ArrowDown") { active = Math.min(active + 1, results.length - 1); render(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { active = Math.max(active - 1, 0); render(); e.preventDefault(); }
    else if (e.key === "Enter" && active >= 0) { pick(active); e.preventDefault(); }
    else if (e.key === "Escape") { close(); e.preventDefault(); e.stopPropagation(); } // don't close the whole form
  });
  input.addEventListener("blur", () => setTimeout(close, 150));
}

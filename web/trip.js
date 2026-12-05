// Trip search: "Which of my listings are worth a stop?"
//
// Two modes:
//   place: listings near one destination
//   route: listings near the drive from a start point (Home by default) to a destination
//
// Two ways to measure:
//   miles:   straight-line distance from the destination, or from the route line
//   minutes: place mode = drive time from the destination to the listing
//            route mode = extra driving = (start -> listing -> destination) - (start -> destination)
//
// To keep requests to the free route service low, listings that are clearly too far
// (by straight-line distance) are skipped before asking for drive times, and answers are remembered.

const Trip = {
  mode: localStorage.getItem("mt_trip_mode") || "place",
  unit: localStorage.getItem("mt_trip_unit") || "miles",
  amount: {
    miles: Number(localStorage.getItem("mt_amount_miles")) || 15,
    minutes: Number(localStorage.getItem("mt_amount_minutes")) || 15,
  },
  from: null, // a place picked in the "From" box; null = Home
  to: null,   // the destination
  cache: null, // remembered results for the current from/to (see compute)
  busy: false,
  error: "",
  runId: 0,

  start() { return Trip.from || (state.settings.home && state.settings.home.lat != null ? state.settings.home : null); },
  active() { return !!Trip.to && (Trip.mode === "place" || !!Trip.start()); },
  limit() { return Trip.amount[Trip.unit]; },
  key() {
    const s = Trip.start();
    return [Trip.mode, Trip.to && Trip.to.label, Trip.mode === "route" && s ? s.lat + "," + s.lng : ""].join("|");
  },

  // Value for one listing in the current unit (miles or minutes), or undefined if not known yet.
  value(item) {
    const c = Trip.cache;
    if (!c || !hasPlace(item)) return undefined;
    return Trip.unit === "miles" ? c.miles[item.id] : c.minutes[item.id];
  },

  // Work out distances/times for every listing that could be within the limit.
  async compute() {
    if (!Trip.active()) { Trip.cache = null; render(); return; }
    const myRun = ++Trip.runId;
    const key = Trip.key();
    if (!Trip.cache || Trip.cache.key !== key) {
      Trip.cache = { key, line: null, baseMinutes: null, miles: {}, minutes: {}, along: {} };
    }
    const c = Trip.cache;
    const listings = state.listings.filter(hasPlace);
    Trip.error = "";
    Trip.busy = true;
    drawTripSummary();
    try {
      // 1. Straight-line miles (and the route line, for route mode).
      if (Trip.mode === "route" && !c.line) {
        const r = await Geo.route(Trip.start(), Trip.to);
        if (myRun !== Trip.runId) return;
        c.line = r.line;
        c.baseMinutes = r.minutes;
        c.routeMiles = r.miles;
      }
      for (const item of listings) {
        if (c.miles[item.id] !== undefined) continue;
        if (Trip.mode === "route") {
          const m = Geo.milesToLine(item, c.line);
          c.miles[item.id] = m.miles;
          c.along[item.id] = m.along;
        } else {
          c.miles[item.id] = Geo.milesBetween(Trip.to, item);
        }
      }

      // 2. Drive times, only for listings close enough that they might qualify.
      if (Trip.unit === "minutes") {
        // A stop that adds M minutes can't be more than about this many miles off the road
        // (driving there and back at highway speed). Generous on purpose.
        const reach = Trip.mode === "route" ? Trip.limit() * 0.75 + 1 : Trip.limit() * 1.2 + 1;
        const need = listings.filter((it) => c.minutes[it.id] === undefined && c.miles[it.id] <= reach);
        if (need.length) {
          if (Trip.mode === "route") {
            const t = await Geo.driveTimes(Trip.start(), Trip.to, need);
            if (myRun !== Trip.runId) return;
            need.forEach((it, i) => { c.minutes[it.id] = Math.max(0, t.fromStart[i] + t.toEnd[i] - c.baseMinutes); });
          } else {
            const t = await Geo.driveTimes(Trip.to, null, need);
            if (myRun !== Trip.runId) return;
            need.forEach((it, i) => { c.minutes[it.id] = t.fromStart[i]; });
          }
        }
      }
    } catch (e) {
      if (myRun !== Trip.runId) return;
      Trip.error = e.message || String(e);
      showToast(Trip.error, true);
    } finally {
      if (myRun === Trip.runId) Trip.busy = false;
    }
    render(true);
  },

  // Filter and sort listings for the current trip.
  filter(items) {
    const lim = Trip.limit();
    const out = items.filter((it) => {
      const v = Trip.value(it);
      return v !== undefined && v <= lim;
    });
    if (Trip.mode === "route") out.sort((a, b) => (Trip.cache.along[a.id] || 0) - (Trip.cache.along[b.id] || 0)); // driving order
    else out.sort((a, b) => Trip.value(a) - Trip.value(b));
    return out;
  },

  // One line for a listing card, e.g. "+7 min extra driving".
  describe(item) {
    const v = Trip.value(item);
    if (v === undefined) return "";
    const to = escapeHtml(Trip.to.label);
    if (Trip.unit === "miles") {
      return Trip.mode === "route"
        ? `<b>${v.toFixed(1)} mi</b> off the route (straight line)`
        : `<b>${v.toFixed(1)} mi</b> from ${to} (straight line)`;
    }
    const min = Math.round(v);
    return Trip.mode === "route"
      ? `<b>+${min} min</b> extra driving`
      : `<b>${min} min</b> drive from ${to}`;
  },
};

// ---------------------------------------------------------------------------
// Map drawing for the trip
// ---------------------------------------------------------------------------
function drawTripOnMap() {
  tripLayer.clearLayers();
  if (!Trip.to) return;
  const p = Trip.to;
  L.marker([p.lat, p.lng], {
    icon: L.divIcon({ className: "dest-icon", html: "📍", iconSize: [26, 26], iconAnchor: [13, 24] }),
    title: p.label,
  }).bindPopup("<b>Going to</b><br>" + escapeHtml(p.label)).addTo(tripLayer);

  if (Trip.mode === "route") {
    const s = Trip.start();
    if (s && Trip.from) {
      L.marker([s.lat, s.lng], {
        icon: L.divIcon({ className: "dest-icon", html: "🚩", iconSize: [26, 26], iconAnchor: [6, 24] }),
        title: s.label,
      }).bindPopup("<b>Starting from</b><br>" + escapeHtml(s.label)).addTo(tripLayer);
    }
    if (Trip.cache && Trip.cache.line) {
      L.polyline(Trip.cache.line, { color: "#1f5f8b", weight: 5, opacity: 0.6, interactive: false }).addTo(tripLayer);
    }
  } else if (Trip.unit === "miles") {
    L.circle([p.lat, p.lng], {
      radius: Trip.limit() * 1609.34, color: "#1f5f8b", weight: 1, fillOpacity: 0.06, interactive: false,
    }).addTo(tripLayer);
  }
}

function fitTrip() {
  if (Trip.mode === "route" && Trip.cache && Trip.cache.line) {
    map.fitBounds(L.polyline(Trip.cache.line).getBounds(), { padding: [30, 30] });
  } else if (Trip.to) {
    const miles = Trip.unit === "miles" ? Trip.limit() : Math.max(Trip.limit() * 0.8, 5);
    map.fitBounds(L.latLng(Trip.to.lat, Trip.to.lng).toBounds(miles * 1609.34 * 2), { padding: [20, 20] });
  }
}

function drawTripSummary() {
  const box = $("tripSummary");
  if (!Trip.to) { box.classList.add("hidden"); return; }
  box.classList.remove("hidden");
  if (Trip.mode === "route" && !Trip.start()) {
    box.textContent = "Set your Home in Settings (⚙), or type a starting point in From.";
    return;
  }
  if (Trip.busy) { box.textContent = "Working out drive times…"; return; }
  if (Trip.error) { box.textContent = "Couldn't finish: " + Trip.error; return; }
  const n = visibleListings().length;
  const what = `${n} listing${n === 1 ? "" : "s"}`;
  const lim = Trip.limit();
  const to = Trip.to.label;
  let text;
  if (Trip.mode === "route") {
    const extra = Trip.cache && Trip.cache.baseMinutes != null
      ? ` (drive: ${Math.round(Trip.cache.routeMiles)} mi, ${fmtMinutes(Trip.cache.baseMinutes)})` : "";
    text = Trip.unit === "miles"
      ? `${what} within ${lim} miles of the route to ${to}${extra}`
      : `${what} within ${lim} min of extra driving on the way to ${to}${extra}`;
  } else {
    text = Trip.unit === "miles" ? `${what} within ${lim} miles of ${to}` : `${what} within a ${lim} min drive of ${to}`;
  }
  box.textContent = text;
}

function fmtMinutes(m) {
  m = Math.round(m);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------
function drawTripControls() {
  // On a phone, show only the destination box until a trip is being planned (saves space).
  document.querySelector(".panel.trip").classList.toggle("collapsed", !Trip.to);
  document.querySelectorAll("#tripMode button").forEach((b) => b.classList.toggle("on", b.dataset.v === Trip.mode));
  document.querySelectorAll("#unitSeg button").forEach((b) => b.classList.toggle("on", b.dataset.v === Trip.unit));
  $("fromRow").classList.toggle("hidden", Trip.mode !== "route");
  $("toLabel").textContent = Trip.mode === "route" ? "To" : "Near";
  const home = state.settings.home;
  $("tripFrom").placeholder = home ? `Home (${home.label})` : "Starting point (or set Home in Settings)";

  const presets = Trip.unit === "miles" ? APP_CONFIG.milePresets : APP_CONFIG.minutePresets;
  const box = $("milePresets");
  box.innerHTML = "";
  for (const n of presets) {
    const b = document.createElement("button");
    b.textContent = n;
    b.title = `${n} ${Trip.unit}`;
    b.className = n === Trip.limit() ? "on" : "";
    b.addEventListener("click", () => setTripAmount(n));
    box.appendChild(b);
  }
  $("customMiles").value = presets.includes(Trip.limit()) ? "" : Trip.limit();
  $("customMiles").title = `Type your own number of ${Trip.unit}`;
}

function setTripAmount(n) {
  n = Number(n);
  if (!(n > 0)) return;
  Trip.amount[Trip.unit] = n;
  localStorage.setItem("mt_amount_" + Trip.unit, String(n));
  drawTripControls();
  if (Trip.active()) Trip.compute();
}

document.querySelectorAll("#tripMode button").forEach((b) =>
  b.addEventListener("click", () => {
    Trip.mode = b.dataset.v;
    localStorage.setItem("mt_trip_mode", Trip.mode);
    drawTripControls();
    Trip.compute();
  })
);
document.querySelectorAll("#unitSeg button").forEach((b) =>
  b.addEventListener("click", () => {
    Trip.unit = b.dataset.v;
    localStorage.setItem("mt_trip_unit", Trip.unit);
    drawTripControls();
    Trip.compute();
  })
);
$("customMiles").addEventListener("change", (e) => setTripAmount(e.target.value));

attachPlaceSearch($("tripPlace"), (place) => { Trip.to = place; drawTripControls(); Trip.compute(); }, () => state.settings.home);
$("tripPlace").addEventListener("focus", () => {
  document.querySelector(".panel.trip").classList.remove("collapsed");
  if (map) map.invalidateSize(); // the map got shorter
});
attachPlaceSearch($("tripFrom"), (place) => { Trip.from = place; Trip.compute(); }, () => state.settings.home);
$("tripFrom").addEventListener("input", () => {
  if (!$("tripFrom").value.trim() && Trip.from) { Trip.from = null; Trip.compute(); } // empty = back to Home
});

$("tripClear").addEventListener("click", () => {
  Trip.to = null;
  Trip.from = null;
  Trip.cache = null;
  Trip.runId++;
  Trip.busy = false;
  $("tripPlace").value = "";
  $("tripFrom").value = "";
  render(true);
});

drawTripControls();

// Where listings and settings are saved.
//
// Two ways to save, with the same functions:
//   1. GoogleStore: the person's own Google Sheet (normal use).
//   2. LocalStore:  this browser only (test mode, used when no Google client ID is set
//                   or when the page is opened with ?test=1).
//
// Each listing is a plain object. COLUMNS below lists its fields in sheet-column order.

const COLUMNS = [
  ["id", "ID"],
  ["dateSaved", "Date saved"],
  ["title", "Title"],
  ["price", "Current price"],
  ["priceSaved", "Price when saved"],
  ["locationText", "Location text"],
  ["lat", "Lat"],
  ["lng", "Lng"],
  ["precision", "Location precision"],
  ["link", "Listing link"],
  ["photo", "Photo URL"],
  ["tag", "Tag"],
  ["notes", "Notes"],
  ["status", "Status"],
  ["lastConfirmed", "Last confirmed active"],
  ["source", "Source"],
];
const NUMBER_FIELDS = ["price", "priceSaved", "lat", "lng"];
const LAST_COL = "P"; // 16 columns: A..P

function rowToListing(row) {
  const item = {};
  COLUMNS.forEach(([key], i) => {
    let v = row[i];
    if (v === undefined || v === null) v = "";
    if (NUMBER_FIELDS.includes(key)) {
      v = v === "" ? null : Number(v);
      if (Number.isNaN(v)) v = null;
    } else {
      v = String(v);
    }
    item[key] = v;
  });
  return item;
}

function listingToRow(item) {
  return COLUMNS.map(([key]) => {
    const v = item[key];
    return v === undefined || v === null ? "" : v;
  });
}

class AuthError extends Error {}

// ---------------------------------------------------------------------------
// Test mode: saves in this browser's localStorage.
// ---------------------------------------------------------------------------
class LocalStore {
  constructor() {
    this.mode = "test";
    this.userName = "Test mode";
  }
  _get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  }
  _set(key, value) { localStorage.setItem(key, JSON.stringify(value)); }

  async loadListings() { return this._get("mt_test_listings", []); }
  async addListing(item) {
    const all = await this.loadListings();
    all.push(item);
    this._set("mt_test_listings", all);
  }
  async updateListing(item) {
    const all = await this.loadListings();
    const i = all.findIndex((x) => x.id === item.id);
    if (i === -1) throw new Error("Listing not found: " + item.id);
    all[i] = item;
    this._set("mt_test_listings", all);
  }
  async updateMany(items) { for (const it of items) await this.updateListing(it); }
  async deleteListing(id) {
    this._set("mt_test_listings", (await this.loadListings()).filter((x) => x.id !== id));
  }
  async loadSettings() { return this._get("mt_test_settings", {}); }
  async saveSettings(settings) { this._set("mt_test_settings", settings); }
  sheetUrl() { return null; }
}

// ---------------------------------------------------------------------------
// Normal use: the person's own Google Sheet.
//
// Sign-in uses Google Identity Services in the browser. The app asks only for
// "drive.file": it can see and change ONLY files it created itself, nothing else
// in the person's Drive. Each Google account gets its own sheet.
// ---------------------------------------------------------------------------
const SCOPES = "openid email profile https://www.googleapis.com/auth/drive.file";
const TOKEN_KEY = "mt_google_token";
const SHEET_ID_KEY = "mt_sheet_id_"; // + email
const APP_PROPERTY = "mpTracker";

function loadGoogleScript() {
  return new Promise((resolve, reject) => {
    if (window.google && google.accounts && google.accounts.oauth2) return resolve();
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Could not load Google sign-in. Check the internet connection."));
    document.head.appendChild(s);
  });
}

class GoogleStore {
  constructor(clientId) {
    this.mode = "google";
    this.clientId = clientId;
    this.token = null;
    this.userName = "";
    this.email = "";
    this.spreadsheetId = null;
    this.listingsSheetId = null;
  }

  // Use a saved sign-in from earlier if it hasn't expired (no popup needed).
  restoreSavedToken() {
    try {
      const saved = JSON.parse(localStorage.getItem(TOKEN_KEY));
      if (saved && saved.expiresAt > Date.now() + 60_000) {
        this.token = saved.token;
        this.email = saved.email || "";
        return true;
      }
    } catch { /* ignore */ }
    return false;
  }

  lastEmail() {
    try { return JSON.parse(localStorage.getItem(TOKEN_KEY))?.email || ""; } catch { return ""; }
  }

  // Must be called from a button tap (browsers block sign-in popups otherwise).
  async signIn() {
    await loadGoogleScript();
    const hint = this.lastEmail();
    const response = await new Promise((resolve, reject) => {
      const client = google.accounts.oauth2.initTokenClient({
        client_id: this.clientId,
        scope: SCOPES,
        login_hint: hint || undefined,
        callback: (r) => (r.error ? reject(new Error(r.error_description || r.error)) : resolve(r)),
        error_callback: (e) => reject(new Error(e.message || e.type || "Sign-in was closed")),
      });
      client.requestAccessToken({ prompt: hint ? "" : "select_account" });
    });
    if (!google.accounts.oauth2.hasGrantedAllScopes(response, "https://www.googleapis.com/auth/drive.file")) {
      throw new Error("Please tick the box that lets Marketplace Tracker use its own sheet in your Google Drive, then try again.");
    }
    this.token = response.access_token;
    const expiresAt = Date.now() + Number(response.expires_in || 3600) * 1000;
    await this.loadUser();
    localStorage.setItem(TOKEN_KEY, JSON.stringify({ token: this.token, expiresAt, email: this.email }));
  }

  signOut() {
    if (this.token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(this.token, () => {});
    localStorage.removeItem(TOKEN_KEY);
    this.token = null;
  }

  async api(url, options = {}) {
    if (!this.token) throw new AuthError("Not signed in");
    const res = await fetch(url, {
      ...options,
      headers: { Authorization: "Bearer " + this.token, "Content-Type": "application/json", ...(options.headers || {}) },
    });
    if (res.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      this.token = null;
      throw new AuthError("Your Google sign-in expired");
    }
    if (!res.ok) {
      let msg = res.status + " " + res.statusText;
      try { msg = (await res.json()).error.message || msg; } catch { /* ignore */ }
      throw new Error("Google said: " + msg);
    }
    return res.status === 204 ? null : res.json();
  }

  async loadUser() {
    const u = await this.api("https://www.googleapis.com/oauth2/v3/userinfo");
    this.userName = u.given_name || u.name || u.email;
    this.email = u.email || "";
  }

  // Find this person's tracker sheet, or create it the first time.
  async connectSheet() {
    if (!this.userName) await this.loadUser();
    const cached = localStorage.getItem(SHEET_ID_KEY + this.email);
    if (cached) {
      try {
        await this.loadSheetIds(cached);
        this.spreadsheetId = cached;
        return;
      } catch (e) {
        if (e instanceof AuthError) throw e;
        localStorage.removeItem(SHEET_ID_KEY + this.email); // deleted or trashed; look again
      }
    }
    const q = encodeURIComponent(`appProperties has { key='${APP_PROPERTY}' and value='v1' } and trashed=false`);
    const found = await this.api(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&orderBy=createdTime`);
    let id = found.files && found.files.length ? found.files[0].id : null;
    if (!id) id = await this.createSheet();
    await this.loadSheetIds(id);
    this.spreadsheetId = id;
    localStorage.setItem(SHEET_ID_KEY + this.email, id);
  }

  async createSheet() {
    const file = await this.api("https://www.googleapis.com/drive/v3/files", {
      method: "POST",
      body: JSON.stringify({
        name: APP_CONFIG.sheetName,
        mimeType: "application/vnd.google-apps.spreadsheet",
        appProperties: { [APP_PROPERTY]: "v1" },
      }),
    });
    const id = file.id;
    const meta = await this.api(`https://sheets.googleapis.com/v4/spreadsheets/${id}?fields=sheets.properties`);
    const firstSheetId = meta.sheets[0].properties.sheetId;
    await this.api(`https://sheets.googleapis.com/v4/spreadsheets/${id}:batchUpdate`, {
      method: "POST",
      body: JSON.stringify({
        requests: [
          { updateSheetProperties: { properties: { sheetId: firstSheetId, title: "Listings", gridProperties: { frozenRowCount: 1 } }, fields: "title,gridProperties.frozenRowCount" } },
          { addSheet: { properties: { title: "Settings" } } },
          { repeatCell: { range: { sheetId: firstSheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: "userEnteredFormat.textFormat.bold" } },
        ],
      }),
    });
    await this.api(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/Listings!A1:${LAST_COL}1?valueInputOption=RAW`, {
      method: "PUT",
      body: JSON.stringify({ values: [COLUMNS.map(([, header]) => header)] }),
    });
    await this.api(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/Settings!A1:B1?valueInputOption=RAW`, {
      method: "PUT",
      body: JSON.stringify({ values: [["Setting", "Value"]] }),
    });
    return id;
  }

  async loadSheetIds(id) {
    const meta = await this.api(`https://sheets.googleapis.com/v4/spreadsheets/${id}?fields=sheets.properties`);
    const listings = meta.sheets.find((s) => s.properties.title === "Listings");
    if (!listings) throw new Error("This sheet has no Listings tab");
    this.listingsSheetId = listings.properties.sheetId;
  }

  valuesUrl(range, extra = "") {
    return `https://sheets.googleapis.com/v4/spreadsheets/${this.spreadsheetId}/values/${encodeURIComponent(range)}${extra}`;
  }

  async loadListings() {
    const data = await this.api(this.valuesUrl(`Listings!A2:${LAST_COL}`, "?valueRenderOption=UNFORMATTED_VALUE"));
    return (data.values || []).filter((r) => r[0]).map(rowToListing);
  }

  async addListing(item) {
    await this.api(this.valuesUrl(`Listings!A:${LAST_COL}`, ":append?valueInputOption=RAW&insertDataOption=INSERT_ROWS"), {
      method: "POST",
      body: JSON.stringify({ values: [listingToRow(item)] }),
    });
  }

  // Row number (1 = header) of each ID, read fresh so edits from another device don't confuse us.
  async rowNumbers() {
    const data = await this.api(this.valuesUrl("Listings!A:A", "?valueRenderOption=UNFORMATTED_VALUE"));
    const map = {};
    (data.values || []).forEach((r, i) => { if (i > 0 && r[0] !== undefined) map[String(r[0])] = i + 1; });
    return map;
  }

  async updateListing(item) { await this.updateMany([item]); }

  async updateMany(items) {
    if (!items.length) return;
    const rows = await this.rowNumbers();
    const data = items.map((item) => {
      const n = rows[item.id];
      if (!n) throw new Error("Listing not found in the sheet: " + item.title);
      return { range: `Listings!A${n}:${LAST_COL}${n}`, values: [listingToRow(item)] };
    });
    await this.api(`https://sheets.googleapis.com/v4/spreadsheets/${this.spreadsheetId}/values:batchUpdate`, {
      method: "POST",
      body: JSON.stringify({ valueInputOption: "RAW", data }),
    });
  }

  async deleteListing(id) {
    const n = (await this.rowNumbers())[id];
    if (!n) return;
    await this.api(`https://sheets.googleapis.com/v4/spreadsheets/${this.spreadsheetId}:batchUpdate`, {
      method: "POST",
      body: JSON.stringify({
        requests: [{ deleteDimension: { range: { sheetId: this.listingsSheetId, dimension: "ROWS", startIndex: n - 1, endIndex: n } } }],
      }),
    });
  }

  // Settings tab: one setting per row, name in column A, value in column B.
  async loadSettings() {
    const data = await this.api(this.valuesUrl("Settings!A2:B", "?valueRenderOption=UNFORMATTED_VALUE"));
    const settings = {};
    for (const [k, v] of data.values || []) {
      if (!k) continue;
      try { settings[k] = JSON.parse(v); } catch { settings[k] = v; }
    }
    return settings;
  }

  async saveSettings(settings) {
    const rows = Object.entries(settings).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]);
    await this.api(this.valuesUrl("Settings!A2:B", ":clear"), { method: "POST", body: "{}" });
    if (rows.length) {
      await this.api(this.valuesUrl(`Settings!A2:B${rows.length + 1}`, "?valueInputOption=RAW"), {
        method: "PUT",
        body: JSON.stringify({ values: rows }),
      });
    }
  }

  sheetUrl() {
    return this.spreadsheetId ? `https://docs.google.com/spreadsheets/d/${this.spreadsheetId}/edit` : null;
  }
}

# Marketplace Tracker: spec

## What it is
A personal tool for a family member who buys and sells on Facebook Marketplace and drives to
bigger cities regularly. It saves listings he's interested in, shows them on a map, and finds
which ones are near a destination or along a drive. Ease of use matters more than anything.
Android phone + Chrome on a computer.

## Hard rules
- No scraping, no bots, no stored Facebook login. Only pages the person already opened are read.
- All Facebook page-reading selectors live in one file (`extension/selectors.js`). If reading fails,
  show the form pre-filled with whatever was found; never fail silently.
- Locations are approximate (town/area). Marked as approximate in the app.
- $0 running cost; no way to get a surprise bill.
- Public repo: no personal data, no saved Facebook pages, no keys.

## Decisions
- **Hosting:** static files on GitHub Pages (`keithsmcorp/marketplace-tracker`). There's no server. HTTPS
  is needed for the Android share menu (PWA share target).
- **Data:** each user's own Google Sheet, created by the app on first sign-in. Tabs: `Listings`
  (one row per listing, 16 columns, see `COLUMNS` in `web/storage.js`) and `Settings` (name/value rows).
  Settings live in the sheet so phone and computer share them.
- **Sign-in:** Google Identity Services in the browser, token model. Scope `drive.file` (the app sees
  only files it created) + `openid email profile`. The Google Cloud project is owned by SK; users only
  sign in. Tokens last ~1 hour; the app shows a one-tap Reconnect. The OAuth app stays in
  "Testing" with each user added as a test user. Publishing would need a home page, privacy policy and
  verified domain on the Branding page. Users see an "unverified app" screen once. The 7-day limit in
  Testing only affects refresh tokens, which the browser token flow doesn't use.
- **Finding the sheet on a new device:** Drive search for the file with app property `mpTracker=v1`.
- **Maps:** OpenStreetMap-based, chosen over Google Maps to avoid billing setup and any chance of a bill.
  Leaflet for the map, OSM tiles, Photon for place search, OSRM demo server for routes (Phase 3).
  All service calls go through `web/geo.js` so a provider can be swapped.
- **Listing ID:** the Facebook item number from the link, so saving the same listing twice updates it.
  Manual entries without a link get a generated ID.
- **"Probably gone"** is computed, not stored: Active + no confirmation for N days (setting, default 21).
- **Trip search** (`web/trip.js`): "To a place" or "Along the way" (start = Home unless another
  From is typed). Miles = straight line from the destination or the route line. Minutes: place mode =
  drive time from the destination; route mode = (start->listing->destination) - (start->destination).
  Listings clearly too far by straight line are skipped before asking for drive times (route:
  0.75 x minutes + 1 mi off the line; place: 1.2 x minutes + 1 mi). Results are remembered per trip.
  Route results are listed in driving order. Drive times come from OSRM's table service, up to 80 per request.
- **Same-town listings** share one numbered map marker whose popup lists them all.
- **Extension hand-off (Phase 2):** the extension doesn't sign in to Google. It reads the open page
  and hands the data to the web app tab, which saves it. That gives one sign-in to set up instead of two.
- **One click:** if the reader finds the title and town, the popup saves immediately (tag = last
  used); tag and note can be changed after. If not, it shows the form pre-filled with what it found.
- **Page reader** relies on the tab title, the "Product photo of …" image description, and the order
  of text (title → price → "Listed … in <town>"), not on Facebook's scrambled class names.
- **Extension permissions:** activeTab + scripting (reads only the tab you clicked on, only when you
  click), storage (remembers last tag), and the web app's address (to hand off listings).
- **Saved-page sync:** clicking Save to Tracker on any Facebook page that isn't a listing looks for
  saved-listing links (`ref=saved`); if found, it syncs right away (one click, no separate button).
  Sold -> "Sold / Unavailable"; still for sale -> last confirmed today, back to Active if it was Sold,
  price updated (price when saved kept, so drops show). Archived listings are left alone. Saved items
  not in the tracker are counted, not added. Listings missing from the Saved list are not changed
  (Facebook may just not have loaded them). All updates go to the sheet in one request.
- **Phone sharing:** the app is installable (manifest + service worker). Its share target is GET to
  `./?title=&text=&url=`. `web/intake.js` finds the link, strips tracking parts from listing links,
  guesses title and price from the shared text, and opens the add form with the town box focused.
  Title is optional for shares ("Listing saved from phone" if blank). Note: some Facebook share links look like
  `facebook.com/share/...` and have no item number, so duplicate checks and Saved-page sync can't match them.
- **Service worker:** network first, falls back to the saved copy only when offline, so updates show right away.
- **Help:** one page (`web/help.html`) with a menu and short task pages (3-6 steps) shown one at a time
  via `#anchor` links. "?" links next to features jump straight to the matching page.
- **Phone layout:** with no trip planned, the trip panel folds down to the destination box.
- **Test mode:** with no client ID, or `?test=1`, data is saved in the browser (localStorage).

## Status values
Active · Sold / Unavailable · Archived (stored) · Probably gone (computed)

## Roadmap
1. [x] Sheet + web app: sign-in, manual add, map/list, Home, destination search
2. [x] Chrome extension: one-click save (reader checked on saved pages; not yet run in real Chrome)
3. [x] Route search: miles / minutes toggle, presets, custom value
4. [x] Android share-menu saving (PWA) (tested by simulating a share; not yet on a real phone)
5. [x] Saved-page sync: sold/unavailable, price drops, last confirmed (checked on the saved sample page)
6. [x] Help guide + setup pages, fresh-eyes run-through (in test mode; real Google sign-in, extension and phone still to try)

## Ideas for later
- Offer to add Facebook-saved listings that aren't in the tracker yet (sync already counts them).
- Collapse the filters row on phones too.

## Not in version 1
Background checking of listings, live alerts, iPhone, Chrome Web Store publishing.

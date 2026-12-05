# Marketplace Tracker

Keeps track of Facebook Marketplace listings you're interested in, shows them on a map,
and answers: "I'm driving to X. Which of my saved listings are close enough to stop at?"

- **Web app** (`web/`): works on phone and computer. Each person signs in with Google and
  gets their own Google Sheet in their own Drive.
- **Chrome extension** (`extension/`): one click to save the listing you're looking at.

It never logs into Facebook and never loads Facebook pages by itself.

## Use it
Open the hosted app (once published): https://keithsmcorp.github.io/marketplace-tracker/

## Run it on this PC (for testing changes)
1. Double-click `start-marketplace-tracker.bat`.
2. It opens http://localhost:8740 in your browser. Close the black window to stop it.

Or from PowerShell in this folder:

```powershell
py -m http.server 8740 --directory web
```

**Test mode:** if `web/config.js` has no `googleClientId`, or you add `?test=1` to the address
(http://localhost:8740/?test=1), the app saves to the browser instead of Google. It's handy for trying
things without touching a real sheet.

## Install the Chrome extension
1. Get the `extension` folder onto the computer (download the repo as a ZIP from GitHub and unzip it).
2. In Chrome, go to `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the `extension` folder.
4. Click the puzzle-piece icon in Chrome's toolbar and pin **Save to Tracker**.

To sync sold listings and prices: open your Saved items on Facebook (Marketplace > You > Saved),
scroll to the bottom, and click the same button.

To save: open a Marketplace listing, click the blue pin button. It saves right away and you
can then change the tag or add a note. If Facebook changed its layout, the popup shows what it
found and you fill in the rest.

How it works: the extension reads the open page (only when you click), then hands the listing to the
Marketplace Tracker tab (it opens one in the background if needed). The web app saves it to your sheet.
The extension never signs in to anything.

## Fixing the page reader (when Facebook changes its layout)
1. In Chrome, open a Marketplace listing and press **Ctrl+S** to save it as "Webpage, Complete".
2. Open `extension/test/reader-test.html` in Chrome (double-click it) and pick the saved file.
   It shows which fields were found and which are MISSING.
3. Fix the rules in `extension/selectors.js` (all page-reading rules are in that one file),
   reload the test page, and check again.
4. In `chrome://extensions`, click the reload arrow on **Save to Tracker**.

## One-time setup
- Google sign-in: see [GOOGLE-CLOUD-SETUP.md](GOOGLE-CLOUD-SETUP.md) (done once by the owner).
- Everything else is in the app's Help pages.

## Files
| File | What it does |
|---|---|
| `web/index.html` | The page layout |
| `web/app.js` | Main app: list, map, forms, trip search |
| `web/storage.js` | Saving: Google Sheet (normal) or browser (test mode) |
| `web/geo.js` | Place search and distances (OpenStreetMap services) |
| `web/config.js` | Settings: Google client ID, map service addresses, presets |
| `web/app.css` | Look and layout |
| `web/help.html` | Help pages |
| `web/trip.js` | Trip search: near a place or along a route, in miles or minutes |
| `web/main.js` | Starts the app (loaded last); install button |
| `web/manifest.webmanifest` | Makes the app installable and adds it to Android's Share menu |
| `web/sw.js` | Service worker (needed to install; works offline with the last copy) |
| `web/intake.js` | Takes in listings from the extension and the phone's Share menu |
| `extension/selectors.js` | **All Facebook page-reading rules** |
| `extension/reader.js` | Reads a listing page using those rules |
| `extension/saved-reader.js` | Reads the Saved items page (for Sync) |
| `extension/popup.*` | The small window that opens when you click the button |
| `extension/background.js` | Delivers listings to the web app tab |
| `extension/bridge.js` | Runs in the web app tab; passes messages to and from the page |
| `extension/config.js` | Web app address |
| `extension/test/reader-test.html` | Checks the page reader against a saved Facebook page |
| `tools/make_icons.py` | Draws the icons (`py tools\make_icons.py`) |

# Marketplace Tracker

Keeps track of Facebook Marketplace listings you're interested in, shows them on a map,
and answers: "I'm driving to X. Which of my saved listings are close enough to stop at?"

- **Web app** (`web/`): works on phone and computer. Each person signs in with Google and
  gets their own Google Sheet in their own Drive.
- **Chrome extension** (`extension/`, coming in Phase 2): one click to save the listing you're looking at.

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

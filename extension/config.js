// Extension settings.
// The extension never signs in to anything. It hands listings to the Marketplace Tracker
// web app (in a tab), and the web app saves them to the person's Google Sheet.

var EXT_CONFIG = {
  // The web app. Opened in a background tab if it isn't open already.
  appUrl: "https://keithsmcorp.github.io/marketplace-tracker/",

  // Tabs that count as "the web app" (the local test copy counts too).
  // These must match "content_scripts" > "matches" in manifest.json.
  appTabPatterns: [
    "https://keithsmcorp.github.io/marketplace-tracker/*",
    "http://localhost:8740/*",
  ],

  // How long to wait for the web app to answer, in seconds.
  timeoutSeconds: 45,
};

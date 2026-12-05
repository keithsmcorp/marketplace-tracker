// Settings for the whole app, kept in one place.
// Nothing in this file is secret: a Google "OAuth client ID" is meant to be public.

window.APP_CONFIG = {
  // From Google Cloud > APIs & Services > Credentials (see GOOGLE-CLOUD-SETUP.md).
  // Leave empty to run in "test mode" (data saved in this browser only).
  googleClientId: "447035964696-0t0i3dl7tp1otmu6hi303ds09md1jdsb.apps.googleusercontent.com",

  // Name of the Google Sheet the app creates in each person's own Drive.
  sheetName: "Marketplace Tracker",

  // Free map services (OpenStreetMap based). No key, no account, no bill.
  tileUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  tileAttribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  placeSearchUrl: "https://photon.komoot.io/api/",
  routingUrl: "https://router.project-osrm.org", // driving routes and drive times

  // Starting map view before a Home is set (center of Michigan's lower peninsula).
  defaultCenter: [43.3, -84.6],
  defaultZoom: 7,

  // Quick-pick buttons for trip search distance.
  milePresets: [5, 10, 15, 30],
  minutePresets: [5, 10, 15, 30],

  // Most drive times to ask the routing service for in one go.
  maxPerRequest: 80,

  // Default number of days before an unconfirmed listing shows "Probably gone".
  defaultStaleDays: 21,
};

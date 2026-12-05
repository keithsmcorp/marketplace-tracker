// =============================================================================
// FACEBOOK PAGE-READING RULES: the ONE place to fix when Facebook changes its layout.
// =============================================================================
//
// Facebook's HTML uses scrambled class names that change often, so these rules
// lean on things that change less: the browser tab title, photo descriptions,
// and the order of words on the page.
//
// How a listing page reads, top to bottom (as of Dec 2026):
//   Bosch Gas Range                 <- title (same as the browser tab title)
//   $100                            <- price, right after the title
//   Listed 19 hours ago in Byron Center, MI   <- town after the word "in"
//   ...
//   Byron Center, MI
//   · Location is approximate       <- town again, just before this text
//
// To check these rules against a saved page, open extension/test/reader-test.html
// (see README.md, "Fixing the page reader").

var FB_RULES = {
  // Listing pages have addresses like facebook.com/marketplace/item/1234567890/
  itemLink: /facebook\.com\/marketplace\/item\/(\d+)/,

  // Clean the browser tab title "(4) Marketplace - Bosch Gas Range | Facebook" down to the title.
  titleCleanup: [
    /^\(\d+\+?\)\s*/,           // "(4) " unread-count prefix
    /^Marketplace\s*[-–—]\s*/i, // "Marketplace - "
    /\s*[|–—-]\s*Facebook\s*$/i // " | Facebook"
  ],

  // Main listing photo: its description starts with this. The rest of the description
  // is the title, which is used if the tab title doesn't work.
  photo: 'img[alt^="Product photo of"]',
  photoAltPrefix: "Product photo of ",

  // A price on its own, e.g. "$100", "$1,250", "$40.50", "Free".
  // (A sale price can show two prices, "$80$100": the first is the current price.)
  price: /^(?:\$\s?[\d,]+(?:\.\d{2})?|Free)/i,

  // How far after the title (counting pieces of text) to look for the price.
  priceWithin: 4,

  // "Listed 19 hours ago in Byron Center, MI"
  listedWord: "Listed",
  inWord: "in",
  listedWithin: 8,

  // Text shown right after the town in the map section.
  approxText: "Location is approximate",

  // What a town looks like: "Byron Center, MI"
  town: /^[A-Za-z0-9 .'’\-]+,\s*[A-Z]{2}$/,

  // Words on the page that are never the title (used if the tab title is missing).
  notTitles: ["Marketplace", "Facebook", "Notifications", "Chats", "Browse Marketplace"],
};

// =============================================================================
// SAVED ITEMS PAGE (for "Sync"): the person's list of listings they tapped Save on.
// =============================================================================
//
// Each saved listing is a link. Its text reads, in order (as of Dec 2026):
//   [Sold] [·] $350 [$425] Giant Cypress Bicycle Grand Rapids, MI
//    status     price  old price (if reduced)  title   town
// and its description (aria-label) reads:
//   "Giant Cypress Bicycle, $350, reduced from $425, Grand Rapids, MI, listing 1234567890123456"

var FB_SAVED_RULES = {
  // Links to saved listings. ("ref=saved" leaves out other Marketplace links on the page.)
  link: 'a[href*="/marketplace/item/"][href*="ref=saved"]',
  // Used only if no links match the line above: any listing link with a description like the one shown.
  backupLink: 'a[href*="/marketplace/item/"][aria-label*=", listing "]',

  // Status words shown before the price.
  soldWords: ["Sold", "Unavailable", "No longer available", "Out of stock", "Expired"],
  pendingWords: ["Pending"],

  // Same price pattern as for listing pages.
  price: /^(?:\$\s?[\d,]+(?:\.\d{2})?|Free)$/i,
};

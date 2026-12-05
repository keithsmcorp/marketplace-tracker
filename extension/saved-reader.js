// Reads Facebook's Saved items page that the person has open. Uses FB_SAVED_RULES in selectors.js.
// Never fetches anything; it only looks at the page.
//
// readSavedPage(doc) returns a list of
//   { id, status: "sold" | "pending" | "active", price, oldPrice, title, town }

var readSavedPage = function (doc) {
  var R = FB_SAVED_RULES;
  var links = doc.querySelectorAll(R.link);
  if (!links.length) links = doc.querySelectorAll(R.backupLink);

  function textsOf(el) {
    var out = [];
    var w = doc.createTreeWalker(el, 4 /* text nodes */);
    var n;
    while ((n = w.nextNode())) {
      var t = n.nodeValue.replace(/[​﻿]/g, "").trim();
      if (t) out.push(t);
    }
    return out;
  }

  function toNumber(priceText) {
    if (!priceText) return null;
    if (/^free$/i.test(priceText)) return 0;
    var n = Number(priceText.replace(/[^0-9.]/g, ""));
    return isNaN(n) ? null : n;
  }

  var seen = {};
  var items = [];
  Array.prototype.forEach.call(links, function (a) {
    var m = (a.getAttribute("href") || "").match(/marketplace\/item\/(\d+)/);
    if (!m || seen[m[1]]) return;
    seen[m[1]] = true;

    var texts = textsOf(a).filter(function (t) { return t !== "·" && t !== "•"; });
    var prices = [];
    var before = [];  // words before the first price (status)
    var after = [];   // words after the prices (title, town)
    texts.forEach(function (t) {
      if (R.price.test(t)) prices.push(t);
      else if (!prices.length) before.push(t);
      else after.push(t);
    });

    var status = "active";
    before.forEach(function (w) {
      if (R.soldWords.some(function (s) { return w.toLowerCase() === s.toLowerCase(); })) status = "sold";
      else if (status !== "sold" && R.pendingWords.some(function (s) { return w.toLowerCase() === s.toLowerCase(); })) status = "pending";
    });

    var item = {
      id: m[1],
      status: status,
      price: toNumber(prices[0]),
      oldPrice: toNumber(prices[1]),
      title: after[0] || "",
      town: after[1] || "",
    };

    // Backup: the link's description "Title, $350, reduced from $425, Town, ST, listing 123"
    var aria = a.getAttribute("aria-label") || "";
    if (aria && (item.price === null || !item.title)) {
      var am = aria.match(/^(.*?),\s*(\$[\d,.]+|Free)(?:,\s*reduced from\s*(\$[\d,.]+))?,\s*(.*?),\s*listing\s*\d+/i);
      if (am) {
        if (!item.title) item.title = am[1];
        if (item.price === null) item.price = toNumber(am[2]);
        if (item.oldPrice === null && am[3]) item.oldPrice = toNumber(am[3]);
        if (!item.town) item.town = am[4];
      }
    }
    items.push(item);
  });
  return items;
};
